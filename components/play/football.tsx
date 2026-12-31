"use client"

import { useEffect, useRef, useState } from "react"
import { type Art, type Camera, drawScene, makeArt, makeScene, moveCamera, paceOf, type Phase, type Scene } from "./field-scene"
import { DOWN, EnterScore, type Entry, startTicket, TopScores, useBoards } from "./leaderboard"
import { guard, isAllowed, isBarred } from "./people"
import CallArt from "./play-art"
import PlayPicker from "./play-picker"
import { useFieldInput } from "./use-field-input"
import { usePixelCanvas } from "./use-pixel-canvas"
import { fromBehind, type Move } from "@/lib/game/carry"
import { pixelStyle } from "@/lib/content"
import { DRIVE, FIELD, type Mode } from "@/lib/game/config"
import { downName, lost, yardLine, yardsGained } from "@/lib/game/downs"
import { applyPlay, newRun, type Run, tick, timesFor } from "@/lib/game/drive"
import { clearGrass, handsInWorld, type Spot } from "@/lib/game/field-art"
import { planRun, runAt } from "@/lib/game/handoff"
import { makesTop, type Played } from "@/lib/game/leaderboard"
import { canAct, dodge, following, isBullet, linedUp, type LivePlay, luckOf, newPlay, type Result, scramble, stepPlay, throwBall } from "@/lib/game/live-play"
import { callName, choicesFor, flip as flipCall, type PlayCall } from "@/lib/game/play-menu"
import { callPlay, playAt } from "@/lib/game/playcall"
import { clearStands, crowdLevel, play as sound, roar, roarFor, setCrowd, soundsOf } from "@/lib/game/sound"
import { type Caught, expectsHandoff, expectsRun, remember, rememberHandoff, rememberRun, watched } from "@/lib/game/scout"
import type { Point } from "@/lib/game/throw"

// Quick Play: the screens and scoreboard around the field, and one run of plays against the clock.

const END_PAUSE = 600 // milliseconds before the final screen's buttons work, so a tap to skip can't hit them

/** Receivers a hard defense has learned to take away on this pass. */
const watching = ({ mode, tape, call }: { mode: Mode; tape: Caught[]; call: PlayCall | null }) => (mode === "hard" && call?.kind === "pass" ? watched(tape, call.play) : [])

/** The yard line of whoever is running with the ball, or where the play started. */
const spotOf = ({ run, play }: { run: Run; play: LivePlay | null }) =>
  play?.carry ? Math.max(1, Math.min(FIELD.length - 1, run.ballOn + Math.round(play.carry.runner.z))) : run.ballOn

const DRAIN = 0.9 // seconds the clock takes to run down after a sack or a turnover, so it's seen

/** What the clock shows. After a play that costs extra time, it runs down instead of jumping. */
function clockOf(run: Run, play: LivePlay | null) {
  if (!play?.result) return { clock: Math.ceil(run.secondsLeft), penalty: 0 }
  const { secondsLeft } = applyPlay(run, play.result.outcome)
  const lost = run.secondsLeft - secondsLeft
  if (lost <= DRIVE.huddleSeconds) return { clock: Math.ceil(secondsLeft), penalty: 0 }
  return { clock: Math.ceil(run.secondsLeft - lost * Math.min(1, play.result.age / DRAIN)), penalty: Math.ceil(lost) }
}

const STRAY = 0.25 // seconds after a play is offered or picked that a second tap doesn't count
const EARLY = 0.35 // seconds before a juke or a spin is ready that pressing it still counts, as soon as it is
const HINTS = 3 // runs after a catch that show how to steer

/** Let go to run: a finger that was down before a catch hasn't moved yet. Let go to throw: a number is held past full power. */
type Tip = "" | "Let go, then drag to run" | "Let go to throw" | "NOBODY CLOSE" | "TOO EARLY"
const wasted = (tip: Tip) => tip === "NOBODY CLOSE" || tip === "TOO EARLY"

const MODE_KEY = "fourth-and-arsh-mode"
const bestKey = (mode: Mode) => `fourth-and-arsh-best5-${mode}` // a new name when old scores can't be compared
const TIPS = [", then throw to an open receiver", ". Nobody open? Scramble and run for it", ". Hold a number for a bullet"] // on the first few passes, after "Space to snap"

/** How to snap the ball, by keyboard or by touch. */
const ToSnap = () => (
  <>
    <span className="pointer-coarse:hidden">Space</span>
    <span className="hidden pointer-coarse:inline">Tap</span> to snap
  </>
)

function resultText({ outcome, touchdown }: Result) {
  if (touchdown) return "TOUCHDOWN!"
  if (outcome.kind === "complete" || outcome.kind === "run") {
    const yards = Math.abs(outcome.yards)
    return outcome.yards === 0 ? "NO GAIN" : `${outcome.yards < 0 ? "LOSS OF " : ""}${yards} ${yards === 1 ? "YARD" : "YARDS"}`
  }
  if (outcome.kind === "incomplete") return (outcome.why ?? "incomplete").toUpperCase()
  return { sack: "SACKED!", intercepted: "PICKED OFF!", fumbled: "FUMBLE!" }[outcome.kind]
}

/** The smaller line under it: what the play was worth, or what the defense was doing. */
function resultNote(before: Run, after: Run, { outcome, touchdown }: Result, defense: string, end: string) {
  const fine = before.score > after.score ? `, -${before.score - after.score} POINTS` : ""
  // A failed last down is worth saying whatever the play was.
  if (!lost(outcome) && !touchdown && before.down === DRIVE.downs && yardsGained(before.ballOn, outcome) < before.toGo) return `-${DRIVE.turnoverSeconds} SEC${fine}. Turnover on downs`
  if (outcome.kind === "fumbled") return `-${DRIVE.turnoverSeconds} SEC${fine}. They got the ball`
  if (outcome.kind === "intercepted") return `-${DRIVE.turnoverSeconds} SEC${fine}. Defense: ${defense}`
  if (outcome.kind === "sack") return `-${DRIVE.sackSeconds} SEC${fine}. Defense: ${defense}`
  if (outcome.kind !== "complete" && outcome.kind !== "run") return `Defense: ${defense}`
  const gained = yardsGained(before.ballOn, outcome)
  const times = timesFor(before, gained)
  const cheer = gained >= 50 ? "HUGE PLAY! " : gained >= 25 ? "BIG PLAY! " : !touchdown && gained >= before.toGo ? "FIRST DOWN! " : ""
  const points = after.score > before.score ? `${cheer}${times > 1 ? `x${times} ` : ""}+${after.score - before.score}` : ""
  const streak = outcome.kind === "complete" && after.streak > 1 ? `STREAK\u00a0${after.streak}` : ""
  return [end, [points, streak].filter(Boolean).join(" ")].filter(Boolean).join(" | ")
}

/** How a run ended, when that needs saying. */
function endOf(play: LivePlay) {
  if (!play.carry || !following(play)) return ""
  return play.carry.end === "out" ? "OUT OF BOUNDS" : fromBehind(play.carry) ? "CAUGHT FROM BEHIND" : ""
}

/** What to press, and what it does. */
const KEYS: [string[], string][] = [
  [["1", "2", "3"], "Pick a play, throw"],
  [["Space"], "Snap the ball"],
  [["C"], "Run with the QB"],
  [["WASD", "Arrows"], "Look and run"],
  [["Q", "E"], "Juke, spin"],
  [["F", "R"], "Flip, change play"],
  [["M"], "Sound on or off"],
]
const TOUCHES: [string[], string][] = [
  [["Tap"], "Pick, snap, throw"],
  [["Hold"], "Throw a bullet"],
  [["Drag"], "Look and run"],
  [["Buttons"], "Scramble, juke, spin"],
]

function Controls({ rows, className }: { rows: [string[], string][]; className: string }) {
  return (
    <dl className={`grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 border-t-4 ${rows === KEYS ? "sm:grid-cols-[auto_1fr_auto_1fr]" : ""} [@media(max-height:480px)]:gap-x-2 [@media(max-height:480px)]:text-[10px] border-[#0d1020] pt-4 text-left text-[10px] sm:text-xs [@media(max-height:480px)]:gap-y-1 [@media(max-height:480px)]:pt-2 ${className}`}>
      {rows.map(([keys, does]) => (
        <div key={does} className="contents">
          <dt className="flex gap-1.5">
            {keys.map((key) => (
              <kbd key={key} className="border-2 border-[#7fe9da] bg-[#0d1020] px-2 py-1 font-[inherit] text-[#ffd21f]">
                {key}
              </kbd>
            ))}
          </dt>
          <dd>{does}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function Football({ onExit }: { onExit: () => void }) {
  const art = useRef<Art | null>(null)
  const scene = useRef<Scene | null>(null)
  const camera = useRef<Camera>({ back: 0, facing: 0, chase: null })
  const game = useRef({
    phase: "title" as Phase,
    run: newRun(),
    count: 0, // plays so far
    clock: 0, // since the game opened, for animation
    play: null as LivePlay | null, // lined up before the snap, and kept until the result has been seen
    lineup: "", // what that play was lined up for
    hands: null as Spot | null, // where the ball was thrown from
    choices: [] as PlayCall[], // the plays to pick from
    call: null as PlayCall | null, // the one that was picked
    aimed: 0, // the one Space picks
    mapped: null as LivePlay | null, // the play whose defense is on the card
    changed: false, // whether it was changed at the line, which works once a down
    since: 0, // when the plays were offered, or one was picked
    ground: [] as boolean[], // whether each of the last few plays was a handoff
    legs: [] as boolean[], // whether each of the last few plays was a good scramble
    mode: "easy" as Mode,
    tape: [] as Caught[], // what the defense has learned, kept from run to run
    seed: 0, // a new one each run, so no two are alike
    caught: 0,
    runs: 0, // after a catch, since the game opened
    tip: "" as Tip, // what the player should know right now
    heard: null as LivePlay | null, // the last moment of the play that has been turned into sound
    shownClock: 0, // while it runs down
    spot: 0, // the yard line on the scoreboard
    early: null as { kind: Move; at: number } | null, // a juke or a spin pressed just before it was ready
    refused: -9, // when a juke or a spin was last pressed too soon
  })
  const plays = useRef<Played[]>([]) // what happened on each play of this run, for the leaderboard
  const ticket = useRef<ReturnType<typeof startTicket> | null>(null)
  const endedAt = useRef(0)
  const calm = useRef(false) // no spinning view for anyone who asked for less motion
  const hudBox = useRef<HTMLDListElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)

  const [hud, setHud] = useState({ phase: "title" as Phase, played: "easy" as Mode, run: newRun(), play: 0, text: "", note: "", good: false, call: null as PlayCall | null, choices: [] as PlayCall[], aimed: 0, changed: false, fined: false, dots: [] as Point[], watch: [] as number[], spy: false, crowd: false, carrying: false, catching: false, thrown: false, hint: false, tip: "" as Tip, caught: 0, ballOn: newRun().ballOn, ...clockOf(newRun(), null) })
  const [best, setBest] = useState({ easy: 0, hard: 0 })
  const [mode, setMode] = useState<Mode>("easy")
  const [record, setRecord] = useState(false)
  const [barred, setBarred] = useState(false) // a bot, which can't play
  const [entry, setEntry] = useState<Entry | "unsaved" | null>(null) // the run that just ended
  const [listing, setListing] = useState(false) // the top scores, on the start screen
  const { boards, setBoards, load } = useBoards()

  const hudBottom = () => (hudBox.current ? hudBox.current.offsetTop + hudBox.current.offsetHeight + 4 : 0)

  const crowding = () => expectsHandoff(game.current.ground, game.current.mode)
  const spying = () => game.current.mode === "hard" && expectsRun(game.current.legs)

  const sync = () => {
    const { phase, run, count, play, caught, runs, tip, call, choices, aimed, changed } = game.current
    const result = play?.result
    // The scoreboard shows the result right away, while the field waits for the next play.
    const after = result ? applyPlay(run, result.outcome) : run
    setHud({
      phase,
      played: game.current.mode,
      run: after,
      play: count,
      caught,
      watch: watching(game.current),
      spy: spying(),
      call,
      choices,
      aimed,
      changed,
      dots: game.current.mode === "easy" && play && call && (phase === "ready" || phase === "live") ? linedUp(play) : [],
      crowd: crowding(),
      fined: after.score < run.score,
      ...clockOf(run, play),
      ballOn: phase === "live" ? spotOf(game.current) : after.ballOn,
      carrying: Boolean(play?.carry),
      catching: Boolean(play?.caught),
      thrown: Boolean(play?.pass),
      hint: !play || !following(play) || runs <= HINTS,
      tip,
      text: result ? resultText(result) : "",
      good: Boolean(result && result.outcome.kind !== "fumbled" && "yards" in result.outcome && result.outcome.yards > 0),
      note: result ? resultNote(run, after, result, play.plan.defense.name, endOf(play)) : "",
    })
  }

  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    art.current = makeArt()
    guard().catch(() => {}) // without it, the server decides by itself
    try {
      const saved = (key: Mode) => Number(localStorage.getItem(bestKey(key))) || 0
      setBest({ easy: saved("easy"), hard: saved("hard") })
      if (localStorage.getItem(MODE_KEY) === "hard") setMode("hard")
    } catch {
      // Storage can be blocked. The game works without a saved best score.
    }
  }, [])

  // The crowd and the field stay in the stadium.
  useEffect(
    () => () => {
      clearStands()
      clearGrass()
    },
    [],
  )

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
    if (isBarred()) return setBarred(true)
    setRecord(false)
    setEntry(null)
    setListing(false)
    plays.current = []
    // The game doesn't wait for the ticket, and carries on without one if the server is down.
    const asked = (ticket.current = startTicket(mode))
    asked.then((answer) => {
      if (answer !== "bot" || ticket.current !== asked) return
      Object.assign(game.current, { phase: "title", play: null, call: null, choices: [] })
      setBarred(true)
      sync()
    })
    roar(0.5)
    Object.assign(game.current, { mode, run: newRun(), seed: Math.floor(Math.random() * 1e6), count: 0, caught: 0, legs: [], ground: [] })
    huddle()
  }

  /** Offers three plays for the next down. */
  const huddle = () => {
    const now = game.current
    Object.assign(now, { phase: "huddle", play: null, call: null, aimed: 0, changed: false, since: now.clock, choices: choicesFor(now.seed, now.count, now.run) })
    camera.current.facing = 0
    sync()
  }

  /** Turns all three plays around. */
  const flip = () => {
    const now = game.current
    if (now.phase !== "huddle") return
    now.choices = now.choices.map(flipCall)
    sound("click")
    sync()
  }

  const aim = (i: number) => {
    game.current.aimed = i
    sync()
  }

  /** Lines up in one of them. -1 is the highlighted one. */
  const pick = (i: number) => {
    const now = game.current
    if (now.phase !== "huddle" || now.clock - now.since < STRAY) return
    Object.assign(now, { phase: "ready", call: now.choices[i < 0 ? now.aimed : i], since: now.clock })
    if (scene.current) now.play = now.mapped = lineUp()
    sound("click")
    sync()
  }

  /** The play about to be run, with the defense picked for it. Drawn up again if the screen changes shape before the snap. */
  const lineUp = (): LivePlay => {
    const now = game.current
    if (now.phase === "live" || now.phase === "result") return now.play!
    const { mode, seed, count, run } = now
    const call = now.call ?? now.choices[now.aimed]
    const pass = call?.kind === "pass" ? call.play : playAt(seed, count)
    const { spread } = scene.current!.view
    const goal = FIELD.length - run.ballOn
    const lineup = `${seed} ${count} ${spread} ${goal} ${JSON.stringify(call)}`
    if (!now.play || now.lineup !== lineup) {
      const back = call?.kind === "run" ? call.run : runAt(seed, count)
      const plan = callPlay(pass, seed + count, { spread, maxZ: goal + FIELD.endZone - 1, mode, watch: watching(now) })
      Object.assign(now, { lineup, play: newPlay({ plan, goal, breaker: (seed + count) % 4, spy: spying(), luck: luckOf(seed, count), back, run: call?.kind === "run" ? planRun(back, plan, luckOf(seed, count), crowding()) : null }) })
    }
    return now.play!
  }

  const snap = () => {
    if (!scene.current || game.current.clock - game.current.since < STRAY) return
    Object.assign(game.current, { play: lineUp(), phase: "live" })
    game.current.heard = game.current.play
    game.current.early = null
    sound("snap")
    input.reset()
    if (game.current.call?.kind === "run") input.forgetKeys()
    sync()
  }

  /** Back to the three plays, once a down: the defense has been seen by now, so looking at it for every play would be too easy. */
  const change = () => {
    const now = game.current
    if (now.phase !== "ready" || now.changed) return
    Object.assign(now, { phase: "huddle", changed: true, since: now.clock, aimed: Math.max(0, now.choices.indexOf(now.call!)), call: null })
    camera.current.facing = 0
    sound("click")
    sync()
  }

  const input = useFieldInput({
    now: () => ({ phase: game.current.phase, play: game.current.play, scale: screen.current.scale }),
    snap,
    skip: () => {
      // A tap or Space moves on once the result has been seen.
      const result = game.current.play?.result
      if (result && result.age > (result.touchdown ? 1.4 : 0.7)) nextPlay()
    },
    throwBall: (receiver, bullet) => {
      const now = game.current
      if (!scene.current || now.phase !== "live") return
      now.hands = handsInWorld(scene.current.view, 1, 0)
      now.play = throwBall(now.play!, receiver, bullet)
      sync()
    },
    scramble: () => startRun(),
    change,
    pick,
    flip,
    aim: (step) => aim((game.current.aimed + step + 3) % 3),
    dodge: (kind) => tryMove(kind),
    look: (pixels) => {
      if (scene.current) camera.current.facing += (pixels / (scene.current.view.focal * screen.current.scale)) * 1.4
    },
    exit: onExit,
  })

  const startRun = () => {
    const now = game.current
    if (now.phase !== "live" || now.play!.carry) return
    now.play = scramble(now.play!)
    if (!now.play.carry) return
    input.letGo()
    sync()
  }

  /** A juke or a spin, toward whichever side they're steering. */
  const tryMove = (kind: Move) => {
    const now = game.current
    const { x } = input.steering()
    if (now.phase !== "live") return
    const wait = now.play?.carry?.recharge ?? 0
    now.early = wait > 0 && wait <= EARLY ? { kind, at: now.clock } : null
    if (now.early) return
    // One flash at a time, so the bar still shows it filling up while they keep pressing
    if (following(now.play!) && wait > 0 && now.clock - now.refused > 0.8) {
      now.refused = now.clock
      sound("refused")
    }
    now.play = dodge(now.play!, kind, Math.abs(x) > 0.3 ? x : 0)
  }

  /** The play is over: the defense learns from it, and the result shows. */
  const finish = ({ outcome, receiver }: Result) => {
    const now = game.current
    now.phase = "result"
    now.legs = rememberRun(now.legs, outcome)
    now.ground = rememberHandoff(now.ground, outcome)
    if (outcome.kind === "complete") {
      now.caught += 1
      if (now.mode === "hard" && now.call?.kind === "pass") now.tape = remember(now.tape, now.call.play, receiver)
    }
    input.letGo()
    sync()
  }

  const nextPlay = () => {
    const now = game.current
    const { outcome } = now.play!.result!
    plays.current.push({ left: now.run.secondsLeft, outcome })
    now.run = applyPlay(now.run, outcome)
    now.count += 1
    if (!now.run.over) return huddle()
    Object.assign(now, { phase: "over", play: null, call: null, choices: [] })
    camera.current.facing = 0
    endedAt.current = performance.now()
    sound("final")
    load()
    const asked = ticket.current
    asked?.then((answer) => {
      if (ticket.current === asked) setEntry(answer && answer !== "bot" ? { ticket: answer.ticket, plays: plays.current } : "unsaved")
    })
    if (now.run.score > best[now.mode]) {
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

  const { canvas, screen } = usePixelCanvas(210, (ctx, { width, height }, seconds) => {
    if (!art.current) return
    if (!scene.current || scene.current.view.width !== width || scene.current.view.height !== height) {
      if (scene.current) sync() // the scoreboard changed size, and the text under it has to move
      scene.current = makeScene(width, height)
    }
    const { view } = scene.current
    const now = game.current
    now.clock += seconds

    if (now.phase === "live") {
      const { caught } = now.play!
      const followed = following(now.play!)
      // The clock waits during a run after a catch, so running for more is never a mistake.
      const second = Math.ceil(now.run.secondsLeft)
      if (!caught) now.run = tick(now.run, seconds)
      if (Math.ceil(now.run.secondsLeft) !== second) {
        if (second <= 11 && now.run.secondsLeft > 0) sound("tick")
        sync()
      }
      now.play = stepPlay(now.play!, input.steering(), seconds * paceOf(now.play!, camera.current))
      if (following(now.play) && !followed) {
        if (now.play.caught) input.forgetKeys()
        input.takeOver()
        now.runs += 1
        sync()
      }
      if (now.early && !now.play.carry?.recharge) tryMove(now.early.kind)
      const held = input.hold.current
      const { carry } = now.play
      const spot = spotOf(now)
      const tip: Tip = following(now.play)
        ? (carry!.slowed > 0 ? (carry!.early ? "TOO EARLY" : "NOBODY CLOSE") : input.resting() ? "Let go, then drag to run" : "")
        : held && canAct(now.play) && isBullet(now.play, held.since) ? "Let go to throw" : ""
      if (tip !== now.tip || spot !== now.spot) {
        Object.assign(now, { tip, spot })
        sync()
      }
      if (now.play.result) finish(now.play.result)
    } else if (now.phase === "result") {
      now.play = stepPlay(now.play!, input.steering(), seconds)
      const { clock, penalty } = clockOf(now.run, now.play)
      if (penalty && clock !== now.shownClock) {
        now.shownClock = clock
        sound("tick")
        sync()
      }
      const { age, touchdown } = now.play.result!
      if (age > (touchdown ? 2.8 : 1.6)) nextPlay()
    }

    const play = lineUp()
    // Turning a phone can bring a different defense, so the card is drawn again.
    if (now.phase === "ready" && now.mapped !== play) {
      now.mapped = play
      sync()
    }
    const { phase, run, clock, hands } = now
    if (now.heard && (phase === "live" || phase === "result")) {
      soundsOf(now.heard, play, run.toGo).forEach(sound)
      if (!now.heard.result) roar(roarFor(play))
      now.heard = play
    }
    setCrowd(crowdLevel(run, run.secondsLeft, phase !== "title" && phase !== "over"))
    moveCamera(view, camera.current, { phase, play, clock, push: input.turning(width), seconds, calm: calm.current })
    const top = Math.ceil(hudBottom() / screen.current.scale)
    const bubbles = drawScene(ctx, scene.current, art.current, { phase, play, downs: run, clock, hands, hold: input.hold.current, top, calm: calm.current, refused: now.refused })
    input.showNumbers(bubbles, clock)
  })

  const { phase, run } = hud
  const { clock, penalty } = hud
  const running = hud.call?.kind === "run"
  const onBoard = phase === "over" && boards !== null && boards !== "down" && !Object.values(boards).flat().some(({ mine }) => mine) && makesTop(boards[hud.played], run.score)

  return (
    <div
      className="absolute inset-0 touch-none select-none overflow-hidden"
      onContextMenu={(event) => event.preventDefault()}
      {...input.handlers}
    >
      <canvas ref={canvas} role="img" aria-label="Football field from the quarterback's view" className="[image-rendering:pixelated]" />

      {phase !== "title" && (
        <dl
          ref={hudBox}
          className="pixel-box pointer-events-none absolute left-1/2 top-3 grid w-[min(94%,34rem)] -translate-x-1/2 grid-cols-[1.1fr_1fr_1.4fr_0.7fr] gap-y-2 text-center text-[10px] sm:text-xs"
        >
          <div>
            <dt className="text-[#7fe9da]">SCORE</dt>
            <dd className={`mt-1 text-sm sm:text-lg ${hud.fined ? "text-[#ff7d8a]" : ""}`}>{run.score}</dd>
          </div>
          <div>
            <dt className={penalty ? "text-[#ff7d8a]" : "text-[#7fe9da]"}>{penalty ? `-${penalty} SEC` : "TIME"}</dt>
            <dd className={`mt-1 text-sm sm:text-lg ${clock <= 10 || penalty ? "text-[#ff7d8a]" : ""}`}>
              {Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}
            </dd>
          </div>
          <div>
            <dt className="text-[#7fe9da]">BALL ON</dt>
            <dd className="mt-1 whitespace-nowrap text-sm sm:text-lg">{yardLine(hud.ballOn)}</dd>
          </div>
          <div>
            <dt className="text-[#7fe9da]">TDS</dt>
            <dd className="mt-1 text-sm sm:text-lg">{run.touchdowns}</dd>
          </div>
          <div className="col-span-4 text-[#ffd166]">
            <dt className="sr-only">Down</dt>
            <dd className="uppercase">{downName(run)}</dd>
          </div>
        </dl>
      )}

      {/* The play card stays up during the play, beside the scoreboard or under it on narrow screens. */}
      {(phase === "ready" || phase === "live") && hud.call && !hud.carrying && (
        <div className="pointer-events-none absolute left-3 top-[6.75rem] w-32 border-4 border-[#0d1020] lg:top-3 lg:w-52 [@media(max-height:480px)]:top-3 [@media(max-height:480px)]:w-32">
          <CallArt call={hud.call} defense={hud.dots} />
        </div>
      )}

      {phase === "huddle" && <PlayPicker calls={hud.choices} aimed={hud.aimed} onAim={aim} onPick={pick} />}

      <div
        role="status"
        className={`pointer-events-none absolute inset-x-0 px-4 text-center ${phase === "ready" ? "bottom-16 sm:bottom-3" : ""}`}
        style={phase === "result" ? { top: hudBottom() } : undefined}
      >
        {phase === "result" && (
          <>
            <p className={`pixel-shout text-2xl sm:text-3xl ${hud.good ? "text-[#ffd21f]" : "text-[#ff7d8a]"}`}>{hud.text}</p>
            {hud.note && <p className="pixel-shout text-xs text-white sm:text-sm">{hud.note}</p>}
          </>
        )}
        {phase === "ready" && hud.call && (
          <div className="pixel-box inline-block text-[10px] leading-loose sm:text-xs">
            <p className="uppercase text-[#ffd166]">{callName(hud.call)}</p>
            <p><ToSnap />
              {running ? ", then hit the gap" : TIPS[hud.play]}</p>
            {running && hud.crowd && <p className="text-[#ff7d8a]">They expect a run</p>}
            {!running && hud.watch.length > 0 && <p className="text-[#ff7d8a]">They&apos;re watching {hud.watch.map((i) => i + 1).join(" and ")}</p>}
            {!running && hud.spy && <p className="text-[#ff7d8a]">They expect you to run</p>}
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

      {phase === "huddle" && (
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            if (event.detail) event.currentTarget.blur() // after a click, the keys go back to picking a play
            flip()
          }}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs"
        >
          Flip
          <span className="pointer-coarse:hidden"> (F)</span>
        </button>
      )}

      {phase === "ready" && !hud.changed && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={change}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs"
        >
          Change play
          <span className="pointer-coarse:hidden"> (R)</span>
        </button>
      )}

      {/* The finger that taps it can stay down and drag to steer. */}
      {phase === "live" && !hud.carrying && !hud.thrown && !running && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (event.button !== 0) return
            startRun()
            if (!game.current.play?.carry) return
            input.startStick(event)
            canvas.current?.parentElement?.setPointerCapture(event.pointerId)
          }}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs"
        >
          Scramble<span className="pointer-coarse:hidden"> (C)</span>
        </button>
      )}
      {phase === "live" && hud.carrying && (
        <div className="absolute bottom-3 right-3 flex flex-col gap-2 text-[10px] sm:flex-row sm:text-xs">
          {(["juke", "spin"] as const).map((kind, i) => (
            <button
              key={kind}
              type="button"
              tabIndex={-1}
              onPointerDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (event.button === 0) tryMove(kind)
              }}
              className="pixel-box min-h-12 min-w-16 capitalize"
            >
              {kind}
              <span className="pointer-coarse:hidden"> ({"QE"[i]})</span>
            </button>
          ))}
        </div>
      )}
      {phase === "live" && !hud.carrying && hud.tip && (
        <p className="pixel-shout pointer-events-none absolute inset-x-0 bottom-24 text-center text-xs text-[#ffd21f] sm:text-sm">{hud.tip}</p>
      )}
      {/* Right above the runner, where the player is looking */}
      {phase === "live" && hud.carrying && wasted(hud.tip) && (
        <p className="pixel-shout pointer-events-none absolute inset-x-0 top-[40%] text-center text-sm text-[#ffd21f] sm:text-lg [@media(max-height:480px)]:top-[47%]">{hud.tip}</p>
      )}
      {phase === "live" && hud.carrying && !wasted(hud.tip) && (
        <div className="pixel-shout pointer-events-none absolute inset-x-0 text-center text-[10px] text-white sm:text-xs" style={{ top: hudBottom() }}>
          {hud.tip ? (
            <p className="text-[#ffd21f]">{hud.tip}</p>
          ) : (
            hud.hint && (
              <p className={`pixel-box mx-auto mt-2 w-fit leading-relaxed ${hud.catching ? "[@media(max-height:480px)]:hidden" : ""}`}>
                <span className="pointer-coarse:hidden">WASD or arrows to run, Q to juke, E to spin</span>
                <span className="hidden pointer-coarse:inline">Drag to run</span>
                <span className="block text-[#ff9aa3]">Red arrows point at tacklers</span>
              </p>
            )
          )}
          {hud.catching && <p className="run-cue mt-2 text-3xl text-[#ffd21f] sm:text-4xl [@media(max-height:480px)]:mt-0 [@media(max-height:480px)]:text-xl">RUN!</p>}
        </div>
      )}

      {(phase === "title" || phase === "over") && (
        <div className="absolute inset-0 flex touch-pan-y overflow-y-auto bg-[#0d1020]/60 p-3 pb-16 sm:pb-3 [@media(max-height:480px)]:p-1">
          <div className={`pixel-box m-auto w-full space-y-5 p-5 text-center [@media(max-height:660px)]:space-y-3 [@media(max-height:660px)]:p-3 [@media(max-height:480px)]:max-w-2xl [@media(max-height:480px)]:!space-y-1.5 [@media(max-height:480px)]:!p-2 ${phase === "title" && !listing && !barred ? "max-w-md md:max-w-3xl" : "max-w-md"}`}>
            {barred ? (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">PEOPLE ONLY</h1>
                <p className="text-xs leading-loose">This game is for people. Bots, agents and AI can&apos;t play it.</p>
              </>
            ) : phase === "title" && listing ? (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">TOP SCORES</h1>
                <TopScores boards={boards} mode={mode} />
              </>
            ) : phase === "title" ? (
              <>
                <h1 className="text-xl leading-relaxed text-[#ffd21f] sm:text-2xl [@media(max-height:480px)]:!text-lg [@media(max-height:480px)]:!leading-none">FOURTH &amp; ARSH</h1>
                <p className="text-xs leading-relaxed sm:text-sm [@media(max-height:480px)]:text-xs">Score as many points as you can in {DRIVE.runSeconds} seconds!</p>
                <p className="text-[10px] text-[#7fe9da] sm:text-xs">People only. No bots, agents or AI.</p>
                <p className="text-[10px] text-[#9fc3cc] [@media(max-height:660px)]:hidden">{pixelStyle.short}</p>
                <ul className="space-y-2 text-left text-[10px] leading-relaxed sm:text-xs [@media(max-height:480px)]:space-y-0.5 [@media(max-height:480px)]:text-[10px]">
                  <li className="[@media(max-height:480px)]:hidden">Throw with an open receiver&apos;s number, or hold it for a fast bullet</li>
                  <li>Reach the yellow line within 4 tries, or lose the ball, points and time</li>
                </ul>
                <Controls rows={KEYS} className="pointer-coarse:hidden" />
                <Controls rows={TOUCHES} className="hidden pointer-coarse:grid [@media(max-height:480px)]:grid-cols-[auto_1fr_auto_1fr_auto_1fr]" />
              </>
            ) : (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">THAT&apos;S THE GAME</h1>
                <p className="text-3xl">{run.score}</p>
                {record && <p className="text-xs text-[#7fe9da]">NEW BEST!</p>}
                <p className="text-[10px] leading-loose sm:text-xs">
                  Touchdowns: {run.touchdowns}
                  <br />
                  Passes caught: {hud.caught}
                  <br />
                  Your best on {mode}: {best[mode]}
                </p>
                {onBoard && entry === "unsaved" && <p className="text-[10px] text-[#ff7d8a] sm:text-xs">{DOWN}</p>}
                {onBoard && entry && entry !== "unsaved" && <EnterScore entry={entry} onSaved={setBoards} />}
                <TopScores boards={boards} mode={mode} />
              </>
            )}
            {!barred && (
              <div role="group" aria-label="Difficulty" className="grid grid-cols-2 gap-2 text-xs">
                {(["easy", "hard"] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={mode === choice}
                    onClick={() => chooseMode(choice)}
                    className={`border-4 border-[#0d1020] p-2 [@media(max-height:480px)]:p-1 uppercase ${mode === choice ? "bg-[#00a792] text-white" : "bg-[#123c4c] text-[#9fc3cc]"}`}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-3 text-xs sm:text-sm [@media(max-height:480px)]:gap-1">
              {!barred && (
                <button ref={startButton} type="button" onClick={(event) => isAllowed(event.nativeEvent) && kickOff()} className="pixel-button [@media(max-height:480px)]:!py-1.5">
                  {phase === "title" ? "Kick off" : "Play again"}
                </button>
              )}
              <div className="flex justify-center gap-6 text-[10px] sm:text-xs">
                {phase === "title" && !barred && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!listing) load()
                      setListing(!listing)
                    }}
                    className="p-2 underline underline-offset-4 [@media(max-height:480px)]:p-1"
                  >
                    {listing ? "How to play" : "Top scores"}
                  </button>
                )}
                <button type="button" onClick={() => settled() && onExit()} className="p-2 underline underline-offset-4 [@media(max-height:480px)]:p-1">
                  Back to town
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
