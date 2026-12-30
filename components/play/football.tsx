"use client"

import { type PointerEvent, useEffect, useRef, useState } from "react"
import PlayArt from "./play-art"
import { usePixelCanvas } from "./use-pixel-canvas"
import { FIELD, GREEN_LASTS, type Mode, MODES, SCRAMBLE, THROW, VIEW } from "@/lib/game/config"
import { defendersAt, isBlitz } from "@/lib/game/coverage"
import { applyPlay, newRun, type PlayOutcome, pocketSeconds, type Run, situation, tick } from "@/lib/game/drive"
import {
  ballInFlight,
  type Bubble,
  drawBall,
  drawBubble,
  drawField,
  drawHands,
  drawPlayer,
  drawRing,
  drawTackled,
  handsInWorld,
  makeCrowd,
  makeView,
  placeBubbles,
  project,
  ROUTE_COLORS,
  type Spot,
  type View,
} from "@/lib/game/field-art"
import { type Look, lookAt, settlePass } from "@/lib/game/pass"
import { callPlay, playAt } from "@/lib/game/playcall"
import { AGAINST, pocketAt } from "@/lib/game/pocket"
import { type Flight, type Plan, PLAYS, playersOnPass, receiverAt } from "@/lib/game/routes"
import { type Caught, remember, watched } from "@/lib/game/scout"
import { makeMove, type Move, type Scramble, startScramble, stepScramble, yardsRun } from "@/lib/game/scramble"
import { type Facing, makeSheet, type Sheet, stride, TEAMS } from "@/lib/game/sprites"
import { QB_DEPTH, viewFor } from "@/lib/game/view"
import { ballAt, hurryAt, type Point, throwTo } from "@/lib/game/throw"

type Phase = "title" | "ready" | "live" | "result" | "over"

interface Result {
  outcome: PlayOutcome
  receiver: number // who caught it, or -1
  defender: number // who intercepted it, or -1
  landing: Point | null
  touchdown: boolean
  age: number
}

/** A thrown ball, and what will come of it. */
interface Pass {
  flight: Flight
  hands: Spot // where it left from
  settled: ReturnType<typeof settlePass>
}

/** A finger, mouse button or key held on a receiver. */
interface Hold {
  id: number | string
  receiver: number
  since: number
  x?: number // where a finger or the mouse went down
}

const TAP = 12 // screen pixels a finger can slide and still count as a tap
const SLIDE = 20 // sliding this far off a number before it's a bullet looks around instead of throwing
const REACH = 32 // screen pixels from a bubble that still count as hitting it
const LATE = 0.2 // seconds a number can still be hit where it used to be, since fingers lag behind eyes
const SETTLE = 0.2 // seconds after the snap before a throw counts, so a double tap can't waste the play
const END_PAUSE = 600 // milliseconds before the final screen's buttons work, so a tap to skip can't hit them
const EDGE = 0.13 // share of the screen at each side where the mouse turns your head
const KEY_TURN = 1.5 // radians a second

const AFTER_CATCH = 0.8 // seconds of running before the tackle

const CROUCH = 1.7 // yards tall for the linemen while they block, low enough to see over
const STANCE = 1.35 // and before the snap
const RUSHING = 1.12 // how much taller the rushers stand, so you can see them coming
const BULK = 1.12 // how much wider they are than everyone else

/** Receivers a hard defense has learned to take away on the next play. */
const watching = ({ mode, tape, seed, play }: { mode: Mode; tape: Caught[]; seed: number; play: number }) =>
  mode === "hard" ? watched(tape, playAt(seed, play)) : []

/** On hard, whether they've seen enough good scrambles lately to expect another. */
const expectsRun = ({ mode, legs }: { mode: Mode; legs: boolean[] }) => mode === "hard" && legs.filter(Boolean).length >= SCRAMBLE.expected.times

const CLOSE = 1.5 // yards the camera stays behind a running quarterback
const STICK = 45 // screen pixels of drag for a full-speed run

const MODE_KEY = "fourth-and-arsh-mode"
const bestKey = (mode: Mode) => `fourth-and-arsh-best-${mode}`
const TIPS: Record<Mode, string[]> = {
  easy: ["Tap to snap, then tap a green number", "Nobody open? Scramble and run for it", "Tap to snap. Hold a number for a bullet"],
  hard: ["Tap to snap, then tap an open receiver", "Nobody open? Scramble and run for it", "Tap to snap. Hold a number for a bullet"],
}
const ENDINGS = { time: "THAT'S THE GAME", downs: "OUT OF DOWNS" }

function resultText({ outcome, touchdown }: Result) {
  if (touchdown) return "TOUCHDOWN!"
  if (outcome.kind === "complete") return outcome.yards === 1 ? "1 YARD" : `${outcome.yards} YARDS`
  if (outcome.kind === "run") {
    const yards = Math.abs(outcome.yards)
    return outcome.yards === 0 ? "NO GAIN" : `${outcome.yards < 0 ? "LOSS OF " : ""}${yards} ${yards === 1 ? "YARD" : "YARDS"}`
  }
  if (outcome.kind === "incomplete") return (outcome.why ?? "incomplete").toUpperCase()
  return { sack: "SACKED!", intercepted: "PICKED OFF! -15 SEC" }[outcome.kind]
}

/** The smaller line under it: what the play was worth, or what the defense was doing. */
function resultNote(before: Run, after: Run, { outcome, touchdown }: Result, defense: string) {
  if (outcome.kind !== "complete" && outcome.kind !== "run") return `Defense: ${defense}`
  const first = !touchdown && outcome.yards >= before.toGo ? "FIRST DOWN! " : ""
  if (outcome.kind === "run") return first || after.score > before.score ? `${first}+${after.score - before.score}` : ""
  return `${first}+${after.score - before.score}${after.streak > 1 ? ` STREAK ${after.streak}` : ""}`
}

export default function Football({ onExit }: { onExit: () => void }) {
  const art = useRef<{ us: Sheet; them: Sheet } | null>(null)
  const scene = useRef<{ view: View; crowd: HTMLCanvasElement[] } | null>(null)
  const game = useRef({
    phase: "title" as Phase,
    run: newRun(),
    play: 0,
    time: 0, // since the snap
    clock: 0, // since the game opened, for animation
    back: 0, // yards the camera is behind the quarterback
    facing: 0, // where the head is turning to, in radians
    looks: [] as Look[], // how open each receiver is
    bubbles: [] as Bubble[],
    trail: [] as { at: number; bubbles: Bubble[] }[], // where the numbers just were
    pass: null as Pass | null,
    scramble: null as Scramble | null,
    legs: [] as boolean[], // whether each of the last few plays was a good scramble
    spread: 1, // fixed at the snap, so turning the phone can't change a play
    plan: null as { key: string; plan: Plan } | null,
    mode: "easy" as Mode,
    tape: [] as Caught[], // what the defense has learned, kept from run to run
    seed: 0, // a new one each run, so no two are alike
    result: null as Result | null,
    caught: 0,
  })
  const hold = useRef<Hold | null>(null)
  const swipe = useRef<{ id: number; x: number; startX: number; startY: number } | null>(null)
  const skipping = useRef<number | null>(null) // the finger that went down on a result
  const endedAt = useRef(0)
  const stick = useRef<{ id: number; x: number; y: number; toX: number; toY: number } | null>(null) // a finger steering a run
  const calm = useRef(false) // no spinning view for anyone who asked for less motion
  const mouse = useRef<number | null>(null) // how far across the screen the mouse is, from 0 to 1
  const held = useRef(new Set<string>())
  const hudBox = useRef<HTMLDListElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)

  const [hud, setHud] = useState({ phase: "title" as Phase, run: newRun(), play: 0, text: "", note: "", art: 0, watch: [] as number[], spy: false, scrambling: false, caught: 0 })
  const [best, setBest] = useState({ easy: 0, hard: 0 })
  const [mode, setMode] = useState<Mode>("easy")
  const [record, setRecord] = useState(false)

  const hudBottom = () => (hudBox.current ? hudBox.current.offsetTop + hudBox.current.offsetHeight + 4 : 0)

  const sync = () => {
    const { phase, run, play, result, caught } = game.current
    // The scoreboard shows the result right away, while the field waits for the next play.
    const after = result ? applyPlay(run, result.outcome) : run
    setHud({ phase, run: after, play, caught, watch: watching(game.current), spy: expectsRun(game.current), scrambling: game.current.scramble !== null, art: playAt(game.current.seed, play), text: result ? resultText(result) : "", note: result ? resultNote(run, after, result, game.current.plan!.plan.defense.name) : "" })
  }

  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    art.current = { us: makeSheet(TEAMS.comets, true), them: makeSheet(TEAMS.foxes, true) }
    try {
      const saved = (key: Mode) => Number(localStorage.getItem(bestKey(key))) || 0
      setBest({ easy: saved("easy"), hard: saved("hard") })
      if (localStorage.getItem(MODE_KEY) === "hard") setMode("hard")
    } catch {
      // Storage can be blocked. The game works without a saved best score.
    }
  }, [])

  // Keep keyboard players on the main button of each screen.
  useEffect(() => {
    if (hud.phase === "title" || hud.phase === "over") startButton.current?.focus()
  }, [hud.phase])

  const chooseMode = (choice: Mode) => {
    setMode(choice)
    try {
      localStorage.setItem(MODE_KEY, choice)
    } catch {
      // Not saved, which is fine.
    }
  }

  /** False just after the last play, when a tap was probably meant to skip the result. */
  const settled = () => performance.now() - endedAt.current > END_PAUSE

  const kickOff = () => {
    if (!settled()) return
    setRecord(false)
    Object.assign(game.current, { phase: "ready", mode, run: newRun(), seed: Math.floor(Math.random() * 1e6), play: 0, time: 0, pass: null, scramble: null, result: null, caught: 0, facing: 0 })
    sync()
  }

  const snap = () => {
    Object.assign(game.current, { phase: "live", time: 0, pass: null, scramble: null, result: null, trail: [] })
    if (scene.current) game.current.spread = scene.current.view.spread
    hold.current = null
    sync()
  }

  const isBullet = (held: Hold) => game.current.time - held.since >= THROW.bulletHold

  /** A throw to this receiver right now. */
  const aimAt = (receiver: number, bullet: boolean, later = 0) => {
    const { plan } = game.current
    const time = game.current.time + later
    return throwTo(plan!.plan, receiver, time, bullet ? "bullet" : "lob", hurryAt(time / pocketSeconds(isBlitz(plan!.plan.defense))))
  }

  /** The color for a receiver. Green only if they'll still be open by the time anyone could react to it. */
  const steadyLook = (receiver: number, bullet: boolean): Look => {
    const { plan } = game.current
    const look = lookAt(plan!.plan, aimAt(receiver, bullet))
    if (look !== "open") return look
    const lasts = [0.5, 1].every((share) => lookAt(plan!.plan, aimAt(receiver, bullet, GREEN_LASTS * share)) === "open")
    return lasts ? "open" : "risky"
  }

  const release = () => {
    const now = game.current
    const held = hold.current
    hold.current = null
    if (!held || !scene.current || now.phase !== "live" || now.pass || !now.plan) return
    const flight = aimAt(held.receiver, isBullet(held))
    now.pass = {
      flight,
      hands: handsInWorld(scene.current.view, 1, 0),
      settled: settlePass(now.plan.plan, flight),
    }
  }

  const letGo = () => {
    hold.current = null
    swipe.current = null
    stick.current = null
  }

  const lineUp = (used: number, time: number) => {
    const { plan, seed, play, phase } = game.current
    const spread = phase === "live" || phase === "result" ? game.current.spread : scene.current!.view.spread
    const blitz = isBlitz(plan!.plan.defense)
    const breaker = (seed + play) % 4
    const line = pocketAt(used, blitz ? -1 : breaker, time)
    // On a narrow screen the line is squeezed like everything else.
    const place = ({ x, z }: Point) => ({ x: x * (0.4 + spread * 0.6), z })
    return { blockers: line.blockers.map(place), rushers: line.rushers.map(place), free: line.free, breaker, blitz }
  }

  /** Tuck the ball and run. */
  const scramble = () => {
    const now = game.current
    if (now.phase !== "live" || now.pass || now.scramble || !now.plan || now.time < SETTLE) return
    const { plan } = now.plan
    const line = lineUp(Math.min(1, now.time / pocketSeconds(isBlitz(plan.defense))), now.time)
    now.scramble = startScramble({ x: 0, z: -QB_DEPTH }, {
      defenders: defendersAt(plan.receivers, plan.defense, now.time),
      rushers: line.rushers,
      blockers: line.blockers,
      mode: now.mode,
      loose: !line.blitz && line.free > 0 ? line.breaker : -1,
      blitzers: plan.defense.jobs.flatMap((job, i) => (job.kind === "rush" ? [i] : [])),
      spy: expectsRun(now),
    })
    letGo()
    sync()
  }

  /** A juke or a spin, toward whichever side they're steering. */
  const dodge = (kind: Move) => {
    const now = game.current
    if (now.phase === "live" && now.scramble) now.scramble = makeMove(now.scramble, kind, Math.abs(steering().x) > 0.3 ? steering().x : 0)
  }

  /** Which way the player is steering: x is right, z is downfield. */
  const steering = (): Point => {
    const on = (...names: string[]) => (names.some((name) => held.current.has(name)) ? 1 : 0)
    const x = on("ArrowRight", "d") - on("ArrowLeft", "a")
    const z = on("ArrowUp", "w") - on("ArrowDown", "s")
    if (x || z || !stick.current) return { x, z }
    return { x: (stick.current.toX - stick.current.x) / STICK, z: (stick.current.y - stick.current.toY) / STICK }
  }

  const finish = (outcome: PlayOutcome, landing: Point | null = null, receiver = -1, defender = -1) => {
    const now = game.current
    const touchdown = (outcome.kind === "complete" || outcome.kind === "run") && now.run.ballOn + outcome.yards >= FIELD.length
    now.phase = "result"
    now.result = { outcome, receiver, defender, landing, touchdown, age: 0 }
    now.legs = [...now.legs, outcome.kind === "run" && outcome.yards >= SCRAMBLE.good].slice(-SCRAMBLE.expected.of)
    if (outcome.kind === "complete") {
      now.caught += 1
      if (now.mode === "hard") now.tape = remember(now.tape, playAt(now.seed, now.play), receiver)
    }
    letGo()
    sync()
  }

  const nextPlay = () => {
    const now = game.current
    now.run = applyPlay(now.run, now.result!.outcome)
    now.play += 1
    Object.assign(now, { phase: now.run.over ? "over" : "ready", time: 0, pass: null, scramble: null, result: null, facing: 0 })
    if (now.run.over) endedAt.current = performance.now()
    if (now.run.over && now.run.score > best[now.mode]) {
      setBest({ ...best, [now.mode]: now.run.score })
      setRecord(true)
      try {
        localStorage.setItem(bestKey(now.mode), String(now.run.score))
      } catch {
        // Not saved, which is fine.
      }
    }
    sync()
  }

  /** A tap or Space moves on once the result has been seen. */
  const skip = () => {
    const { phase, result } = game.current
    if (phase === "result" && result!.age > (result!.touchdown ? 1.4 : 0.7)) nextPlay()
  }

  const { canvas, screen } = usePixelCanvas(210, (ctx, { width, height }, seconds) => {
    if (!art.current) return
    if (!scene.current || scene.current.view.width !== width || scene.current.view.height !== height) {
      const view = makeView(width, height)
      scene.current = { view, crowd: makeCrowd(544, Math.round(height * 0.6)) }
    }
    const { view, crowd } = scene.current
    const { us, them } = art.current
    const now = game.current
    now.clock += seconds

    if (now.phase === "live") {
      now.time += seconds
      const second = Math.ceil(now.run.secondsLeft)
      now.run = tick(now.run, seconds)
      if (Math.ceil(now.run.secondsLeft) !== second) sync()
    } else if (now.phase === "result") {
      now.result!.age += seconds
      if (now.result!.age > (now.result!.touchdown ? 2.8 : 1.6)) nextPlay()
    }

    // Where everyone is
    const { run, pass } = now
    const goal = FIELD.length - run.ballOn
    const end = goal + FIELD.endZone - 1
    const spread = now.phase === "live" || now.phase === "result" ? now.spread : view.spread
    const key = `${now.seed} ${now.play} ${spread} ${end}`
    if (now.plan?.key !== key) {
      now.plan = { key, plan: callPlay(playAt(now.seed, now.play), now.seed + now.play, { spread, maxZ: end, mode: now.mode, watch: watching(now) }) }
    }
    const { plan } = now.plan
    const pocket = pocketSeconds(isBlitz(plan.defense))
    const time = now.time + (now.result ? Math.min(now.result.age, AFTER_CATCH) : 0)
    const landing = pass && (pass.settled.at < pass.flight.time ? ballAt(pass.flight, pass.settled.at) : pass.flight.target)
    if (now.phase === "live" && now.scramble) {
      now.scramble = stepScramble(now.scramble, steering(), defendersAt(plan.receivers, plan.defense, now.time), goal, seconds)
      if (now.scramble.end) finish({ kind: "run", yards: yardsRun(now.scramble, goal) })
    }
    const { scramble: carry } = now
    const { receivers, defenders } = pass
      ? playersOnPass(plan, pass.flight, time - pass.flight.thrownAt)
      : { receivers: plan.receivers.map((receiver) => receiverAt(receiver, time)), defenders: carry?.defenders ?? defendersAt(plan.receivers, plan.defense, time) }

    if (now.phase === "live") {
      if (pass && landing && now.time - pass.flight.thrownAt >= pass.settled.at) {
        const { result } = pass.settled
        finish(
          result,
          landing,
          result.kind === "complete" ? result.receiver : -1,
          result.kind === "intercepted" ? result.defender : -1,
        )
      } else if (!pass && !carry && now.time >= pocket) {
        finish({ kind: "sack" })
      }
    }

    // Look around: keys, the mouse near an edge, or a swipe. After a throw, watch the ball.
    const { turn } = view
    const overBubble = mouse.current !== null && now.bubbles.some(({ x }) => Math.abs(x - mouse.current! * width) < 14)
    // On a run the camera goes with the quarterback, and closes in if it started further back.
    if (carry) {
      view.x = carry.qb.x
      now.back += (Math.min(now.back, CLOSE) - now.back) * (1 - Math.exp(-seconds * 5))
      view.behind = now.back - carry.qb.z
      now.facing = Math.max(-0.45, Math.min(0.45, carry.qb.vx * 0.05))
    } else {
      now.back = viewFor(width / height).back
      view.x = 0
      view.behind = QB_DEPTH + now.back
    }
    if (pass && landing) {
      now.facing = Math.atan2(landing.x, landing.z + view.behind)
    } else if (!carry && (now.phase === "ready" || now.phase === "live")) {
      const on = (...names: string[]) => (names.some((name) => held.current.has(name)) ? 1 : 0)
      let push = on("ArrowRight", "d") - on("ArrowLeft", "a")
      if (mouse.current !== null && !hold.current && !overBubble) {
        if (mouse.current < EDGE) push = mouse.current / EDGE - 1
        if (mouse.current > 1 - EDGE) push = 1 - (1 - mouse.current) / EDGE
      }
      now.facing += push * KEY_TURN * seconds
    }
    now.facing = Math.max(-turn, Math.min(turn, now.facing))
    view.yaw += (now.facing - view.yaw) * (1 - Math.exp(-seconds * (pass ? 5 : 14)))
    view.eye += ((pass ? VIEW.watch : (carry?.end === "tackled" ? 0.8 : VIEW.eye)) - view.eye) * (1 - Math.exp(-seconds * (pass ? 4 : 14)))
    if (now.phase === "title" || now.phase === "over") view.yaw = Math.sin(now.clock * 0.25) * 0.25

    // Draw, far to near
    const result = now.result
    const party = result?.touchdown || ((result?.outcome.kind === "complete" || result?.outcome.kind === "run") && result.outcome.yards >= 20)
    const shake = (result?.outcome.kind === "sack" || carry?.end === "tackled") && result && result.age < 0.35 ? Math.round(Math.sin(result.age * 80) * 4) : 0
    const still = view.yaw
    view.yaw += shake / view.focal
    if (carry?.move?.kind === "spin" && !calm.current) {
      const share = 1 - carry.move.left / SCRAMBLE.spin.lasts
      view.yaw += carry.move.side * share * Math.PI * 2
    }
    drawField(ctx, view, crowd[Math.floor(now.clock * (party ? 8 : 2)) % 2], { ballOn: run.ballOn, toGo: run.toGo })

    const running = now.phase === "live" || (result !== null && result.age < AFTER_CATCH)
    /** How someone moving from one spot to another a tenth of a second later is running. */
    const gait = (from: Point, to: Point, i: number) => stride(now.clock, running ? Math.hypot(to.x - from.x, to.z - from.z) * 10 : 0, i)
    const facing = (from: Point, to: Point, still: Facing): Facing =>
      !running || Math.abs(to.x - from.x) < Math.abs(to.z - from.z) * 1.2 ? still : to.x > from.x ? "right" : "left"
    const people: { z: number; draw: () => void }[] = []

    receivers.forEach((spot, i) => {
      if (result?.receiver === i && result.outcome.kind === "complete" && result.landing) {
        // Run on after the catch, then get tackled or celebrate. A long stretch is a diving catch.
        const { landing } = result
        const dive = !result.touchdown && Math.hypot(landing.x - spot.x, landing.z - spot.z) > 0.8
        const share = dive ? 1 : Math.min(1, result.age / AFTER_CATCH)
        const reach = Math.min(1, result.age / 0.12)
        const stop = Math.min(result.touchdown ? goal + 4 : result.outcome.yards, end)
        const from = spot.z + (landing.z - spot.z) * reach
        const z = dive ? from : from + (Math.max(from, stop) - from) * share
        const x = spot.x + (landing.x - spot.x) * reach
        const jump = result.touchdown && share === 1 ? Math.abs(Math.sin(now.clock * 7)) * 1.2 : 0
        people.push({
          z: z - 1.5, // in front of anyone nearby
          draw: () => {
            if (share === 1 && !result.touchdown) drawTackled(ctx, view, us.right[1], x, z)
            else {
              const step = stride(now.clock, share === 1 ? 0 : 6, i)
              drawPlayer(ctx, view, share === 1 ? us.down[0] : us.up[step.frame], x, z, jump + step.lift)
            }
            // Held overhead after a touchdown, otherwise tucked under an arm
            const height = result.touchdown && share === 1 ? 3.1 + jump : share === 1 ? 0.4 : 1.1
            drawBall(ctx, view, x + 0.6, height, z, 0)
          },
        })
      } else {
        const ahead = receiverAt(plan.receivers[i], time + 0.1)
        const step = gait(spot, ahead, i)
        // Coming back for the ball, or stopped and waiting for it, they face the quarterback.
        const back = time > 0.5 && ahead.z - spot.z < 0.02 && Math.abs(ahead.x - spot.x) < 0.3
        people.push({ z: spot.z, draw: () => drawPlayer(ctx, view, us[facing(spot, ahead, back ? "down" : "up")][step.frame], spot.x, spot.z, step.lift) })
      }
    })
    // After a catch the closest defender makes the tackle. After a pick, he goes to the ball.
    const chase = result?.landing && (result.defender >= 0 || (result.receiver >= 0 && !result.touchdown)) ? result.landing : null
    const gaps = defenders.map((spot) => (chase ? Math.hypot(spot.x - chase.x, spot.z - chase.z) : 0))
    const chaser = !chase ? -1 : result!.defender >= 0 ? result!.defender : gaps.indexOf(Math.min(...gaps))
    const later = defendersAt(plan.receivers, plan.defense, time + 0.1)
    defenders.forEach((covering, i) => {
      let spot = covering
      let dive = 0 // the tackle, from leaving the ground to landing
      if (chase && i === chaser && gaps[i] < 9) {
        const pick = result!.defender >= 0
        const share = Math.min(1, result!.age / (pick ? 0.15 : AFTER_CATCH))
        const yards = result!.outcome.kind === "complete" ? result!.outcome.yards : chase.z
        const goalSpot = pick ? chase : { x: chase.x + 0.7, z: Math.max(chase.z, yards) + 0.3 }
        if (!pick) dive = Math.max(0, (share - 0.8) / 0.2)
        spot = { x: spot.x + (goalSpot.x - spot.x) * share, z: spot.z + (goalSpot.z - spot.z) * share }
      }
      const ahead = pass
        ? playersOnPass(plan, pass.flight, time - pass.flight.thrownAt + 0.1).defenders[i]
        : carry
          ? { x: covering.x + carry.defenders[i].vx * 0.1, z: covering.z + carry.defenders[i].vz * 0.1 }
          : later[i]
      const still = time < 0.5 || (carry && carry.elapsed >= carry.notice[i]) || plan.defense.jobs[i].kind === "rush" ? "down" : "up"
      const step = gait(covering, ahead, i + 3)
      people.push({ z: spot.z, draw: () => {
        if (carry?.defenders[i].down) drawTackled(ctx, view, them.left[1], spot.x, spot.z)
        else if (dive > 0) drawTackled(ctx, view, them.left[1], spot.x, spot.z, (1 - dive) * 0.9)
        else drawPlayer(ctx, view, them[facing(spot, ahead, still)][step.frame], spot.x, spot.z, step.lift)
        if (result?.defender === i) drawBall(ctx, view, spot.x + 0.6, 1.1, spot.z, 0)
      } })
    })

    // The pocket. After a throw it holds, so nobody arrives late.
    const thrown = pass ? pass.flight.thrownAt / pocket : 1
    const used = Math.min(1, now.time / pocket, Math.max(thrown, 0.7))
    const pocketed = lineUp(used, time)
    const line = carry ? { ...pocketed, blockers: carry.blockers, rushers: carry.rushers, free: carry.shed.includes(0) ? 1 : 0 } : pocketed
    const rise = Math.min(1, now.time / 0.25)
    const tall = STANCE + (CROUCH - STANCE) * rise
    const lineman = (sheet: Sheet, facing: "up" | "down", { x, z }: Point, i: number, grow: number, loose: boolean) => {
      // Short, choppy steps while locked up, and a full stride once free
      const step = stride(now.clock, running ? (loose ? 6 : 2) : 0, i)
      const pushing = running && !loose && now.time > 0.12
      const images = pushing ? (facing === "up" ? sheet.pushUp : sheet.pushDown) : sheet[facing]
      people.push({ z, draw: () => drawPlayer(ctx, view, images[step.frame], x, z, step.lift * (loose ? 1 : 0.4), tall * grow, (BULK * CROUCH) / tall) })
    }
    line.blockers.forEach((spot, i) => {
      // Whoever lost the rusher ends up on the ground.
      if (!line.blitz && line.free > 0.25 && AGAINST[line.breaker] === i) people.push({ z: spot.z, draw: () => drawTackled(ctx, view, us.right[0], spot.x, spot.z) })
      else lineman(us, "up", spot, i, 1, false)
    })
    line.rushers.forEach((spot, i) => {
      if (carry?.rushers[i].down) people.push({ z: spot.z, draw: () => drawTackled(ctx, view, them.left[1], spot.x, spot.z) })
      else lineman(them, "down", spot, i + 5, RUSHING, carry ? carry.elapsed >= carry.shed[i] : !line.blitz && line.free > 0 && i === line.breaker)
    })
    if (pass && !result) {
      const at = ballInFlight(pass.flight, now.time - pass.flight.thrownAt, pass.hands)
      if (project(view, at.x, at.y, at.z).scale) {
        drawRing(ctx, view, pass.flight.target)
        people.push({ z: at.z, draw: () => drawBall(ctx, view, at.x, at.y, at.z, now.clock) })
      }
    }
    // A missed ball bounces and rolls instead of disappearing.
    if (pass && landing && result?.outcome.kind === "incomplete") {
      const age = Math.min(result.age, 1.2)
      const height = pass.settled.at < pass.flight.time ? ballAt(pass.flight, pass.settled.at).y * Math.max(0, 1 - age * 3) : 0
      const bounce = Math.abs(Math.cos(age * 6)) * 1.3 * (1 - age / 1.2)
      const roll = (age * 2) / pass.flight.time
      const z = landing.z + roll
      people.push({ z, draw: () => drawBall(ctx, view, landing.x + (landing.x * roll) / 20, 0.2 + Math.max(height, bounce), z, now.clock) })
    }
    people.sort((a, b) => b.z - a.z).forEach((person) => person.draw())

    // The receivers' bubbles. In easy mode their color shows who's open.
    const holding = now.phase === "live" && !pass ? hold.current : null
    if (now.phase === "ready" || (now.phase === "live" && !pass && !carry)) {
      if (now.phase === "live") now.looks = plan.receivers.map((_, i) => steadyLook(i, holding?.receiver === i && isBullet(holding)))
      now.bubbles = placeBubbles(view, receivers, Math.ceil(hudBottom() / screen.current.scale))
      now.trail = [...now.trail.filter(({ at }) => now.clock - at <= LATE), { at: now.clock, bubbles: now.bubbles }]
      now.bubbles.forEach((bubble) => {
        const i = bubble.receiver
        const mine = holding?.receiver === i
        drawBubble(ctx, view, bubble, receivers[i], {
          look: now.phase === "live" && MODES[now.mode].colors ? now.looks[i] : null,
          charge: mine ? Math.min(1, (now.time - holding.since) / THROW.bulletHold) : 0,
          tint: now.phase === "ready" ? ROUTE_COLORS[i] : undefined,
          bullet: mine && isBullet(holding),
          faded: holding !== null && !mine,
        })
      })
    } else {
      now.bubbles = []
      now.trail = []
    }

    // The hands draw back while a throw is held, and drop after it.
    const windUp = holding ? Math.min(1, (now.time - holding.since) / THROW.bulletHold) : 0
    const after = pass ? Math.max(0, 1 - (time - pass.flight.thrownAt) / 0.18) : windUp
    const sway = now.phase === "live" ? Math.round(Math.sin(now.clock * (carry ? 20 : 10)) * (carry ? 4 : 1)) : 0
    drawHands(ctx, view, after, 0, !pass, sway)
    view.yaw = still

    // On a run, how soon the next juke or spin is ready
    if (now.phase === "live" && carry) {
      const ready = 1 - carry.recharge / SCRAMBLE.juke.recharge
      const bar = Math.round(Math.min(80, width * 0.34))
      const x = Math.round((width - bar) / 2)
      ctx.fillStyle = "#0d1020"
      ctx.fillRect(x - 2, height - 9, bar + 4, 7)
      ctx.fillStyle = ready >= 1 ? "#7fe9ff" : "#3a6f86"
      ctx.fillRect(x, height - 7, Math.round(bar * ready), 3)
    }

    // How long until the sack
    if (now.phase === "live" && !pass && !carry) {
      const left = 1 - now.time / pocket
      const bar = Math.round(Math.min(120, width * 0.5))
      const x = Math.round((width - bar) / 2)
      ctx.fillStyle = "#0d1020"
      ctx.fillRect(x - 2, height - 9, bar + 4, 7)
      ctx.fillStyle = left > 0.5 ? "#4ade80" : left > 0.25 ? "#ffd21f" : "#ff4d5e"
      ctx.fillRect(x, height - 7, Math.round(bar * left), 3)
    }

    if (result?.touchdown) {
      const colors = ["#ffd21f", "#00c9ae", "#ffffff", "#e0245e"]
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = colors[i % 4]
        const fall = (result.age * (50 + (i % 7) * 12) + i * 31) % height
        ctx.fillRect(Math.round((i * 47 + Math.sin(result.age * 3 + i) * 6) % width), Math.round(fall), 3, 3)
      }
    }
  })

  /** The receiver whose number is under a finger, or was a moment ago, or -1. */
  const bubbleAt = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect()
    const { scale } = screen.current
    const nearest = (bubbles: Bubble[]) => {
      const gaps = bubbles.map(({ x, y }) =>
        Math.hypot(event.clientX - box.left - (x + 0.5) * scale, event.clientY - box.top - (y + 0.5) * scale),
      )
      const gap = Math.min(...gaps)
      return { gap, receiver: gap <= Math.max(REACH, scale * 11) ? bubbles[gaps.indexOf(gap)].receiver : -1 }
    }
    const { bubbles, trail } = game.current
    const direct = nearest(bubbles)
    if (direct.receiver >= 0) return direct.receiver
    return trail.map((past) => nearest(past.bubbles)).reduce((best, next) => (next.gap < best.gap ? next : best), direct).receiver
  }

  // Keyboard: Space snaps, 1 to 3 throw, C scrambles, arrows or WASD look around and run. On a run, Q jukes and E spins.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === "Escape") return onExit()
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if ((event.target as HTMLElement).closest("button, a, input, textarea")) return
      const now = game.current
      const name = event.key.length === 1 ? event.key.toLowerCase() : event.key
      const receiver = ["1", "2", "3"].indexOf(name)
      if (name === " " || name === "Enter") {
        event.preventDefault()
        if (event.repeat) return
        if (now.phase === "ready") snap()
        else skip()
      } else if (now.scramble && (name === "q" || name === "e")) {
        if (!event.repeat) dodge(name === "q" ? "juke" : "spin")
      } else if (receiver >= 0) {
        // Like a tap, only for a receiver you can see
        if (!now.bubbles.some((bubble) => bubble.receiver === receiver)) return
        if (!event.repeat && now.phase === "live" && now.time >= SETTLE && !now.pass && !now.scramble && !hold.current) hold.current = { id: name, receiver, since: now.time }
      } else if (name === "c") {
        if (!event.repeat) scramble()
      } else if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "w", "a", "s", "d"].includes(name)) {
        event.preventDefault()
        held.current.add(name)
      }
    }
    const up = (event: KeyboardEvent) => {
      const name = event.key.length === 1 ? event.key.toLowerCase() : event.key
      held.current.delete(name)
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

  const { phase, run } = hud
  const clock = Math.ceil(run.secondsLeft)
  const good = hud.text === "TOUCHDOWN!" || hud.text.includes("YARD")

  return (
    <div
      className="absolute inset-0 touch-none select-none overflow-hidden"
      onContextMenu={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        const now = game.current
        if (event.button === 0 && now.phase === "result") skipping.current = event.pointerId
        if (event.button !== 0 || (now.phase !== "ready" && now.phase !== "live")) return
        event.currentTarget.setPointerCapture(event.pointerId)
        ;(document.activeElement as HTMLElement | null)?.blur()
        if (now.scramble) {
          stick.current ??= { id: event.pointerId, x: event.clientX, y: event.clientY, toX: event.clientX, toY: event.clientY }
          return
        }
        const receiver = now.phase === "live" && now.time >= SETTLE && !now.pass && !hold.current ? bubbleAt(event) : -1
        if (receiver >= 0) hold.current = { id: event.pointerId, receiver, since: now.time, x: event.clientX }
        else swipe.current ??= { id: event.pointerId, x: event.clientX, startX: event.clientX, startY: event.clientY }
      }}
      onPointerMove={(event) => {
        const box = event.currentTarget.getBoundingClientRect()
        mouse.current = event.pointerType === "mouse" && !swipe.current ? (event.clientX - box.left) / box.width : null
        if (stick.current?.id === event.pointerId) {
          stick.current.toX = event.clientX
          stick.current.toY = event.clientY
          return
        }
        const held = hold.current
        if (held?.id === event.pointerId && !isBullet(held) && Math.abs(event.clientX - held.x!) > SLIDE) {
          hold.current = null
          swipe.current ??= { id: event.pointerId, x: held.x!, startX: held.x!, startY: event.clientY }
        }
        if (swipe.current?.id !== event.pointerId || !scene.current) return
        const { focal } = scene.current.view
        game.current.facing += ((event.clientX - swipe.current.x) / (focal * screen.current.scale)) * 1.4
        swipe.current.x = event.clientX
      }}
      onPointerLeave={() => {
        mouse.current = null
      }}
      onPointerUp={(event) => {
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
        if (tapped && game.current.phase === "ready") snap()
      }}
      onPointerCancel={(event) => {
        if (skipping.current === event.pointerId) skipping.current = null
        if (stick.current?.id === event.pointerId) stick.current = null
        if (hold.current?.id === event.pointerId || swipe.current?.id === event.pointerId) letGo()
      }}
    >
      <canvas ref={canvas} role="img" aria-label="Football field from the quarterback's view" className="[image-rendering:pixelated]" />

      {phase !== "title" && (
        <dl
          ref={hudBox}
          className="pixel-box pointer-events-none absolute left-1/2 top-3 grid w-[min(94%,34rem)] -translate-x-1/2 grid-cols-3 gap-y-2 text-center text-[10px] sm:text-xs"
        >
          <div>
            <dt className="text-[#7fe9da]">SCORE</dt>
            <dd className="mt-1 text-sm sm:text-lg">{run.score}</dd>
          </div>
          <div>
            <dt className="text-[#7fe9da]">TIME</dt>
            <dd className={`mt-1 text-sm sm:text-lg ${clock <= 10 ? "text-[#ff7d8a]" : ""}`}>
              {Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}
            </dd>
          </div>
          <div>
            <dt className="text-[#7fe9da]">TDS</dt>
            <dd className="mt-1 text-sm sm:text-lg">{run.touchdowns}</dd>
          </div>
          <div className="col-span-3 text-[#ffd166]">
            <dt className="sr-only">Down</dt>
            <dd className="uppercase">{situation(run)}</dd>
          </div>
        </dl>
      )}

      {/* The play card stays up during the play, beside the scoreboard or under it on narrow screens. */}
      {(phase === "ready" || phase === "live") && !hud.scrambling && (
        <div className="pointer-events-none absolute left-3 top-[6.75rem] w-32 border-4 border-[#0d1020] lg:top-3 lg:w-52 [@media(max-height:480px)]:top-3 [@media(max-height:480px)]:w-32">
          <PlayArt play={hud.art} />
        </div>
      )}

      <div
        role="status"
        className={`pointer-events-none absolute inset-x-0 px-4 text-center ${phase === "ready" ? "bottom-16 sm:bottom-3" : ""}`}
        style={phase === "result" ? { top: hudBottom() } : undefined}
      >
        {phase === "result" && (
          <>
            <p className={`pixel-shout text-2xl sm:text-3xl ${good ? "text-[#ffd21f]" : "text-[#ff7d8a]"}`}>{hud.text}</p>
            {hud.note && <p className="pixel-shout text-xs text-white sm:text-sm">{hud.note}</p>}
          </>
        )}
        {phase === "ready" && (
          <div className="pixel-box inline-block text-[10px] leading-loose sm:text-xs">
            <p className="uppercase text-[#ffd166]">{PLAYS[hud.art].name}</p>
            <p>{TIPS[mode][hud.play] ?? "Tap to snap"}</p>
            {hud.watch.length > 0 && <p className="text-[#ff7d8a]">They&apos;re watching {hud.watch.map((i) => i + 1).join(" and ")}</p>}
            {hud.spy && <p className="text-[#ff7d8a]">They expect you to run</p>}
          </div>
        )}
      </div>

      {phase !== "title" && phase !== "over" && (
        <button
          type="button"
          onClick={onExit}
          onPointerDown={(event) => event.stopPropagation()}
          className="pixel-box absolute bottom-3 left-3 text-[10px]"
        >
          Quit
        </button>
      )}

      {/* The finger that taps it can stay down and drag to steer. */}
      {phase === "live" && !hud.scrambling && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (event.button !== 0) return
            scramble()
            if (!game.current.scramble) return
            stick.current = { id: event.pointerId, x: event.clientX, y: event.clientY, toX: event.clientX, toY: event.clientY }
            canvas.current?.parentElement?.setPointerCapture(event.pointerId)
          }}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs"
        >
          Scramble<span className="pointer-coarse:hidden"> (C)</span>
        </button>
      )}
      {phase === "live" && hud.scrambling && (
        <div className="absolute bottom-3 right-3 flex flex-col gap-2 text-[10px] sm:flex-row sm:text-xs">
          {(["juke", "spin"] as const).map((kind, i) => (
            <button
              key={kind}
              type="button"
              tabIndex={-1}
              onPointerDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (event.button === 0) dodge(kind)
              }}
              className="pixel-box min-h-12 min-w-16 capitalize"
            >
              {kind}
              <span className="pointer-coarse:hidden"> ({"QE"[i]})</span>
            </button>
          ))}
        </div>
      )}
      {phase === "live" && hud.scrambling && (
        <p className="pixel-shout pointer-events-none absolute inset-x-0 text-center text-[10px] text-white sm:text-xs" style={{ top: hudBottom() }}>
          <span className="pointer-coarse:hidden">WASD or arrows to run, Q to juke, E to spin</span>
          <span className="hidden pointer-coarse:inline">Drag to run</span>
        </p>
      )}

      {(phase === "title" || phase === "over") && (
        <div className="absolute inset-0 flex touch-pan-y overflow-y-auto bg-[#0d1020]/60 p-3">
          <div className="pixel-box m-auto w-full max-w-md space-y-5 p-5 text-center [@media(max-height:480px)]:max-w-xl [@media(max-height:480px)]:space-y-2.5 [@media(max-height:480px)]:p-3">
            {phase === "title" ? (
              <>
                <h1 className="text-xl leading-relaxed text-[#ffd21f] sm:text-2xl">FOURTH &amp; ARSH</h1>
                <ul className="space-y-3 text-left [@media(max-height:480px)]:space-y-1.5 text-[10px] leading-relaxed sm:text-xs">
                  <li>1. Tap to snap the ball</li>
                  <li>2. Tap an open receiver&apos;s number, or hold it for a fast bullet</li>
                  <li>
                    3. Nobody open? <span className="pointer-coarse:hidden">Press C and run. Q jukes, E spins</span>
                    <span className="hidden pointer-coarse:inline">Tap Scramble and drag to run</span>
                  </li>
                  <li>4. Reach the yellow line within 4 tries</li>
                  <li>{mode === "easy" ? "5. Green is open, yellow is risky, red is covered" : "5. No colors, and the defense learns your habits"}</li>
                </ul>
                <p className="text-[10px] leading-relaxed text-[#7fe9da] pointer-coarse:hidden">
                  Keyboard: Space to snap, 1 2 3 to throw, C to scramble, WASD or arrows to look and run
                </p>
                <p className="text-[10px] leading-relaxed sm:text-xs [@media(max-height:480px)]:hidden">75 seconds. Score all you can.</p>
              </>
            ) : (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">{ENDINGS[run.over ?? "time"]}</h1>
                <p className="text-3xl">{run.score}</p>
                {record && <p className="text-xs text-[#7fe9da]">NEW BEST!</p>}
                <p className="text-[10px] leading-loose sm:text-xs">
                  Touchdowns: {run.touchdowns}
                  <br />
                  Passes caught: {hud.caught}
                  <br />
                  Your best on {mode}: {best[mode]}
                </p>
              </>
            )}
            <div role="group" aria-label="Difficulty" className="grid grid-cols-2 gap-2 text-xs">
              {(["easy", "hard"] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={mode === choice}
                  onClick={() => chooseMode(choice)}
                  className={`border-4 border-[#0d1020] p-2 uppercase ${mode === choice ? "bg-[#00a792] text-white" : "bg-[#123c4c] text-[#9fc3cc]"}`}
                >
                  {choice}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-3 text-xs sm:text-sm">
              <button ref={startButton} type="button" onClick={kickOff} className="pixel-button">
                {phase === "title" ? "Kick off" : "Play again"}
              </button>
              <button type="button" onClick={() => settled() && onExit()} className="p-2 text-[10px] underline underline-offset-4 sm:text-xs">
                Back to town
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
