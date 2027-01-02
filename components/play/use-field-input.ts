import { type PointerEvent, useEffect, useRef } from "react"
import type { Move } from "@/lib/game/carry"
import type { Bubble } from "@/lib/game/field-art"
import { canAct, following, isBullet, type LivePlay } from "@/lib/game/live-play"
import { keysToward, lookKeys, steers } from "@/lib/game/steer"
import type { Point } from "@/lib/game/throw"
import type { Phase } from "@/lib/game/quick-play"
import { isAllowed } from "./people"

/** A finger, mouse button or key held on a receiver. */
export interface Hold {
  id: number | string
  receiver: number
  since: number
  x?: number // where a finger or the mouse went down
}

const TAP = 12 // screen pixels a finger can slide and still count as a tap
const SLIDE = 20 // sliding this far off a number before it's a bullet looks around instead of throwing
const REACH = 32 // screen pixels from a bubble that still count as hitting it
const LATE = 0.2 // seconds a number can still be hit where it used to be, since fingers lag behind eyes
const EDGE = 0.13 // share of the screen at each side where the mouse turns your head
const STICK = 45 // screen pixels of drag for a full-speed run

interface Actions {
  /** What's going on right now. scale is screen pixels for each game pixel. */
  now: () => { phase: Phase; play: LivePlay | null; scale: number }
  snap: () => void
  skip: () => void
  throwBall: (receiver: number, bullet: boolean) => void
  unseen: (receiver: number) => void // a throw to someone who isn't on the screen
  scramble: () => void
  change: () => void // run it instead, or go back to a pass
  dodge: (kind: Move) => void
  pick: (i: number) => void // one of the plays, or -1 for the highlighted one
  flip: () => void // turns the plays around
  aim: (step: number) => void // moves the highlight
  look: (pixels: number) => void // a swipe sideways
  exit: () => void
}

/** A key's name. The number row counts by where it is, since some keyboards, like French ones, need Shift for a number. */
const keyOf = ({ key, code }: KeyboardEvent) => /^(?:Digit|Numpad)([123])$/.exec(code)?.[1] ?? (key.length === 1 ? key.toLowerCase() : key)

/** Fingers, the mouse and the keyboard, turned into snaps, throws, looks and runs. */
export function useFieldInput({ now, snap, skip, throwBall, unseen, scramble, change, pick, flip, aim, dodge, look, exit }: Actions) {
  const hold = useRef<Hold | null>(null)
  const swipe = useRef<{ id: number; x: number; y: number; startX: number; startY: number } | null>(null)
  const skipping = useRef<number | null>(null) // the finger that went down on a result
  const stick = useRef<{ id: number; x: number; y: number; toX: number; toY: number; early?: boolean } | null>(null) // a finger steering a run, and whether it was down before the catch
  const mouse = useRef<number | null>(null) // how far across the screen the mouse is, from 0 to 1
  const last = useRef<Point>({ x: 0, z: 0 }) // the way a lifted finger was steering, which a receiver keeps
  const held = useRef(new Set<string>())
  const ignored = useRef(new Set<string>()) // keys held for looking around when the ball was thrown
  const wanted = useRef<{ id: string; receiver: number } | null>(null) // a number held down for a receiver who isn't on the screen yet
  const numbers = useRef<Bubble[]>([])
  const trail = useRef<{ at: number; bubbles: Bubble[] }[]>([]) // where the numbers just were

  /** How far the steering finger has gone, where 1 is full speed. */
  const dragged = (): Point =>
    stick.current ? { x: (stick.current.toX - stick.current.x) / STICK, z: (stick.current.y - stick.current.toY) / STICK } : { x: 0, z: 0 }

  /** Moves the steering finger. Past full speed the middle comes along behind it, so turning back never takes a long drag. */
  const drag = (x: number, y: number) => {
    const at = stick.current!
    Object.assign(at, { toX: x, toY: y })
    const far = Math.hypot(x - at.x, y - at.y)
    if (far > STICK) {
      at.x = x - ((x - at.x) / far) * STICK
      at.y = y - ((y - at.y) / far) * STICK
    }
    if (steers(dragged())) last.current = dragged()
  }

  /** Which way the player is steering: x is right, z is downfield. */
  const steering = (): Point => {
    const keys = keysToward(held.current, ignored.current)
    if (keys.x || keys.z) return keys
    const pulled = dragged()
    const { play } = now()
    return play && following(play) && !steers(pulled) ? last.current : pulled
  }

  /** Whether a finger that was down before the catch hasn't moved or lifted yet. */
  const resting = () => stick.current?.early === true && !steers(dragged()) && !steers(last.current)

  /** Which way the head turns, from -1 to 1: keys, or the mouse near an edge. width is in game pixels. */
  const turning = (width: number) => {
    const at = mouse.current
    const overNumber = at !== null && numbers.current.some(({ x }) => Math.abs(x - at * width) < 14)
    if (at !== null && !hold.current && !overNumber) {
      if (at < EDGE) return at / EDGE - 1
      if (at > 1 - EDGE) return 1 - (1 - at) / EDGE
    }
    return keysToward(held.current).x
  }

  /** Lets go of everything. steering keeps the finger that's on the stick, for a scramble it just started. */
  const letGo = (steering = false) => {
    hold.current = null
    swipe.current = null
    wanted.current = null
    if (!steering) stick.current = null
    last.current = { x: 0, z: 0 }
    ignored.current.clear()
  }

  /** A new play: nothing held or shown before the snap can throw. */
  const reset = () => {
    hold.current = null
    wanted.current = null
    trail.current = []
  }

  /** Remembers where the numbers were drawn, so they can be tapped. null when there are none to tap. */
  const showNumbers = (bubbles: Bubble[] | null, clock: number) => {
    numbers.current = bubbles ?? []
    trail.current = bubbles ? [...trail.current.filter(({ at }) => clock - at <= LATE), { at: clock, bubbles }] : []
    const { phase, play } = now()
    if (!wanted.current || hold.current || phase !== "live" || !canAct(play!)) return
    const { id, receiver } = wanted.current
    if (!numbers.current.some((bubble) => bubble.receiver === receiver)) return
    wanted.current = null
    hold.current = { id, receiver, since: play!.time }
  }

  const release = () => {
    const { play } = now()
    const held = hold.current
    hold.current = null
    if (held && play) throwBall(held.receiver, isBullet(play, held.since))
    // Any other finger that's down may steer the receiver soon, starting from where it is now.
    if (swipe.current) Object.assign(swipe.current, { startX: swipe.current.x, startY: swipe.current.y })
  }

  /** Puts a finger down to steer from here. */
  const startStick = ({ pointerId, clientX, clientY }: PointerEvent) => {
    stick.current = { id: pointerId, x: clientX, y: clientY, toX: clientX, toY: clientY }
  }

  /** Keys that are down now were for turning the head, and don't steer until they're pressed again. */
  const forgetKeys = () => {
    ignored.current = lookKeys(held.current)
    last.current = { x: 0, z: 0 }
  }

  /** Anyone still holding one by now means to go that way. */
  const useKeys = () => ignored.current.clear()

  /** Someone has the ball: a finger that's already down steers. */
  const takeOver = () => {
    if (!swipe.current) return
    const { id, x, y, startX, startY } = swipe.current
    stick.current = { id, x: startX, y: startY, toX: x, toY: y, early: true }
    drag(x, y)
    swipe.current = null
  }

  /** The receiver whose number is under a finger, or was a moment ago, or -1. */
  const numberAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect()
    const { scale } = now()
    const nearest = (bubbles: Bubble[]) => {
      const gaps = bubbles.map(({ x, y }) =>
        Math.hypot(event.clientX - box.left - (x + 0.5) * scale, event.clientY - box.top - (y + 0.5) * scale),
      )
      const gap = Math.min(...gaps)
      return { gap, receiver: gap <= Math.max(REACH, scale * 11) ? bubbles[gaps.indexOf(gap)].receiver : -1 }
    }
    const direct = nearest(numbers.current)
    if (direct.receiver >= 0) return direct.receiver
    return trail.current.map((past) => nearest(past.bubbles)).reduce((best, next) => (next.gap < best.gap ? next : best), direct).receiver
  }

  // Keyboard: 1 to 3 pick a play, F flips it, and throw after the snap. Space snaps, C scrambles, R goes back to pick another play, arrows or WASD look around and run. On a run, Q jukes and E spins.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (!isAllowed(event)) return // made by a script, not a person
      if (event.key === "Escape") return void (event.repeat || exit())
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const { phase, play } = now()
      const name = keyOf(event)
      const on = event.target as HTMLElement
      // On the start and final screens the keys work the page. During the game, only the ones that press a button do.
      if (phase === "title" || phase === "over" || on.closest("input, textarea")) return
      if ((name === " " || name === "Enter") && on.closest("button, a")) return
      const receiver = ["1", "2", "3"].indexOf(name)
      if (receiver >= 0 || name === " ") mouse.current = null // on the keyboard now, so a mouse left near an edge doesn't turn the head
      if (name === " " || name === "Enter") {
        event.preventDefault()
        if (event.repeat) return
        if (phase === "huddle") pick(-1)
        else if (phase === "ready") snap()
        else skip()
      } else if (phase === "live" && (name === "q" || name === "e")) {
        if (!event.repeat) dodge(name === "q" ? "juke" : "spin")
      } else if (phase === "huddle" && name === "f") {
        if (!event.repeat) flip()
      } else if (phase === "huddle" && receiver >= 0) {
        if (!event.repeat) pick(receiver)
      } else if (phase === "huddle" && ["ArrowLeft", "ArrowRight", "a", "d"].includes(name)) {
        event.preventDefault()
        aim(name === "ArrowLeft" || name === "a" ? -1 : 1)
      } else if (receiver >= 0) {
        if (event.repeat || phase !== "live" || play!.run || play!.pass || play!.carry || hold.current) return
        // Like a tap, only for a receiver you can see, or could a moment ago. Held down, it waits for them.
        if (!trail.current.some(({ bubbles }) => bubbles.some((bubble) => bubble.receiver === receiver))) {
          wanted.current = { id: name, receiver }
          return unseen(receiver)
        }
        hold.current = { id: name, receiver, since: play!.time }
      } else if (name === "c") {
        if (!event.repeat) scramble()
      } else if (name === "r") {
        if (!event.repeat && phase === "ready") change()
      } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "w", "a", "s", "d"].includes(name)) {
        event.preventDefault()
        held.current.add(name)
        if (!event.repeat) {
          ignored.current.delete(name)
          last.current = { x: 0, z: 0 }
        }
      }
    }
    const up = (event: KeyboardEvent) => {
      const name = keyOf(event)
      held.current.delete(name)
      ignored.current.delete(name)
      if (wanted.current?.id === name) wanted.current = null
      if (hold.current?.id === name) release()
    }
    const blur = () => {
      held.current.clear()
      mouse.current = null
      letGo()
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", blur)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", blur)
    }
  })

  const handlers = {
    onPointerDown: (event: PointerEvent) => {
      if (!isAllowed(event.nativeEvent)) return // made by a script, not a person
      const { phase, play } = now()
      if (event.button === 0 && phase === "result") skipping.current = event.pointerId
      if (event.button !== 0 || (phase !== "ready" && phase !== "live")) return
      event.currentTarget.setPointerCapture(event.pointerId)
      ;(document.activeElement as HTMLElement | null)?.blur()
      if (play?.carry) {
        if (!stick.current) startStick(event)
        return
      }
      const receiver = phase === "live" && canAct(play!) && !hold.current ? numberAt(event) : -1
      if (receiver >= 0) hold.current = { id: event.pointerId, receiver, since: play!.time, x: event.clientX }
      else swipe.current ??= { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY }
    },
    onPointerMove: (event: PointerEvent) => {
      const box = event.currentTarget.getBoundingClientRect()
      // Resting on a button, or on the way to one, isn't looking around.
      const onButton = (event.target as HTMLElement).closest("button") !== null
      mouse.current = event.pointerType === "mouse" && !swipe.current && !onButton ? (event.clientX - box.left) / box.width : null
      if (stick.current?.id === event.pointerId) {
        drag(event.clientX, event.clientY)
        return
      }
      const held = hold.current
      if (held?.id === event.pointerId && !isBullet(now().play!, held.since) && Math.abs(event.clientX - held.x!) > SLIDE) {
        hold.current = null
        swipe.current ??= { id: event.pointerId, x: held.x!, y: event.clientY, startX: held.x!, startY: event.clientY }
      }
      if (swipe.current?.id !== event.pointerId) return
      look(event.clientX - swipe.current.x)
      swipe.current.x = event.clientX
      swipe.current.y = event.clientY
    },
    onPointerLeave: () => {
      mouse.current = null
    },
    onPointerUp: (event: PointerEvent) => {
      if (skipping.current === event.pointerId) {
        skipping.current = null
        skip()
      }
      if (stick.current?.id === event.pointerId) stick.current = null
      if (hold.current?.id === event.pointerId) release()
      if (swipe.current?.id !== event.pointerId) return
      const { startX, startY } = swipe.current
      swipe.current = null
      const tapped = Math.hypot(event.clientX - startX, event.clientY - startY) < TAP
      if (tapped && now().phase === "ready") snap()
    },
    onPointerCancel: (event: PointerEvent) => {
      if (skipping.current === event.pointerId) skipping.current = null
      if (stick.current?.id === event.pointerId) stick.current = null
      if (hold.current?.id === event.pointerId || swipe.current?.id === event.pointerId) letGo()
    },
  }

  return { hold, handlers, steering, turning, letGo, reset, showNumbers, startStick, takeOver, forgetKeys, useKeys, resting }
}
