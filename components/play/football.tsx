"use client"

import { useEffect, useRef, useState } from "react"
import { type Art, type Camera, drawScene, makeArt, makeScene, moveCamera, paceOf, type Phase, type Scene } from "./field-scene"
import PlayArt, { RunArt } from "./play-art"
import { useFieldInput } from "./use-field-input"
import { usePixelCanvas } from "./use-pixel-canvas"
import type { Move } from "@/lib/game/carry"
import { DRIVE, FIELD, type Mode } from "@/lib/game/config"
import { downName, lost, yardLine, yardsGained } from "@/lib/game/downs"
import { applyPlay, newRun, type Run, tick, timesFor } from "@/lib/game/drive"
import { handsInWorld, type Spot } from "@/lib/game/field-art"
import { planRun, type RunCall, runAt } from "@/lib/game/handoff"
import { canAct, dodge, following, isBullet, type LivePlay, luckOf, newPlay, type Result, scramble, stepPlay, throwBall } from "@/lib/game/live-play"
import { callPlay, playAt } from "@/lib/game/playcall"
import { PLAYS } from "@/lib/game/routes"
import { crowdLevel, play as sound, roar, roarFor, setCrowd, soundsOf } from "@/lib/game/sound"
import { type Caught, expectsHandoff, expectsRun, remember, rememberHandoff, rememberRun, watched } from "@/lib/game/scout"

// Quick Play: the screens and scoreboard around the field, and one run of plays against the clock.

const END_PAUSE = 600 // milliseconds before the final screen's buttons work, so a tap to skip can't hit them

/** Receivers a hard defense has learned to take away on the next play. */
const watching = ({ mode, tape, seed, count }: { mode: Mode; tape: Caught[]; seed: number; count: number }) =>
  mode === "hard" ? watched(tape, playAt(seed, count)) : []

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

const EARLY = 0.35 // seconds before a juke or a spin is ready that pressing it still counts, as soon as it is
const HINTS = 3 // runs after a catch that show how to steer

/** Let go to run: a finger that was down before a catch hasn't moved yet. Let go to throw: a number is held past full power. */
type Tip = "" | "Let go, then drag to run" | "Let go to throw" | "NOBODY CLOSE"

const MODE_KEY = "fourth-and-arsh-mode"
const bestKey = (mode: Mode) => `fourth-and-arsh-best3-${mode}` // a new name when old scores can't be compared
const TIPS: Record<Mode, string[]> = {
  easy: ["Tap to snap, then tap an open receiver", "Nobody open? Scramble and run for it", "Tap to snap. Hold a number for a bullet"],
  hard: ["Tap to snap, then tap an open receiver", "Nobody open? Scramble and run for it", "Tap to snap. Hold a number for a bullet"],
}
const RUNS = { inside: "Inside run", outside: "Outside run", draw: "Draw" }
const runName = ({ kind, side }: RunCall) => `${RUNS[kind]} ${side < 0 ? "left" : "right"}`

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
function resultNote(before: Run, after: Run, { outcome, touchdown }: Result, defense: string, out: boolean) {
  // A failed last down is worth saying whatever the play was.
  if (!lost(outcome) && !touchdown && before.down === DRIVE.downs && yardsGained(before.ballOn, outcome) < before.toGo) return `-${DRIVE.turnoverSeconds} SEC. Turnover on downs`
  if (outcome.kind === "fumbled") return `-${DRIVE.turnoverSeconds} SEC. They got the ball`
  if (outcome.kind === "intercepted") return `-${DRIVE.turnoverSeconds} SEC. Defense: ${defense}`
  if (outcome.kind === "sack") return `-${DRIVE.sackSeconds} SEC. Defense: ${defense}`
  if (outcome.kind !== "complete" && outcome.kind !== "run") return `Defense: ${defense}`
  const gained = yardsGained(before.ballOn, outcome)
  const times = timesFor(before, gained)
  const cheer = gained >= 50 ? "HUGE PLAY! " : gained >= 25 ? "BIG PLAY! " : !touchdown && gained >= before.toGo ? "FIRST DOWN! " : ""
  const points = after.score > before.score ? `${cheer}${times > 1 ? `x${times} ` : ""}+${after.score - before.score}` : ""
  const streak = outcome.kind === "complete" && after.streak > 1 ? `STREAK ${after.streak}` : ""
  return [out ? "OUT OF BOUNDS" : "", [points, streak].filter(Boolean).join(" ")].filter(Boolean).join(" | ")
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
    handoff: false, // whether the next play is a run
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
  const endedAt = useRef(0)
  const calm = useRef(false) // no spinning view for anyone who asked for less motion
  const hudBox = useRef<HTMLDListElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)

  const [hud, setHud] = useState({ phase: "title" as Phase, run: newRun(), play: 0, text: "", note: "", good: false, art: 0, watch: [] as number[], spy: false, handoff: null as RunCall | null, crowd: false, carrying: false, catching: false, hint: false, tip: "" as Tip, caught: 0, ballOn: newRun().ballOn, ...clockOf(newRun(), null) })
  const [best, setBest] = useState({ easy: 0, hard: 0 })
  const [mode, setMode] = useState<Mode>("easy")
  const [record, setRecord] = useState(false)

  const hudBottom = () => (hudBox.current ? hudBox.current.offsetTop + hudBox.current.offsetHeight + 4 : 0)

  const crowding = () => game.current.mode === "hard" && expectsHandoff(game.current.ground)
  const spying = () => game.current.mode === "hard" && expectsRun(game.current.legs)

  const sync = () => {
    const { phase, run, count, seed, play, caught, runs, tip, handoff } = game.current
    const result = play?.result
    // The scoreboard shows the result right away, while the field waits for the next play.
    const after = result ? applyPlay(run, result.outcome) : run
    setHud({
      phase,
      run: after,
      play: count,
      caught,
      watch: watching(game.current),
      spy: spying(),
      handoff: handoff ? runAt(seed, count) : null,
      crowd: crowding(),
      ...clockOf(run, play),
      ballOn: phase === "live" ? spotOf(game.current) : after.ballOn,
      carrying: Boolean(play?.carry),
      catching: Boolean(play?.caught),
      hint: !play || !following(play) || runs <= HINTS,
      tip,
      art: playAt(seed, count),
      text: result ? resultText(result) : "",
      good: Boolean(result && result.outcome.kind !== "fumbled" && "yards" in result.outcome && result.outcome.yards > 0),
      note: result ? resultNote(run, after, result, play.plan.defense.name, following(play) && play.carry?.end === "out") : "",
    })
  }

  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    art.current = makeArt()
    try {
      const saved = (key: Mode) => Number(localStorage.getItem(bestKey(key))) || 0
      setBest({ easy: saved("easy"), hard: saved("hard") })
      if (localStorage.getItem(MODE_KEY) === "hard") setMode("hard")
    } catch {
      // Storage can be blocked. The game works without a saved best score.
    }
  }, [])

  useEffect(() => () => setCrowd(0), []) // the crowd stays in the stadium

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
    roar(0.5)
    Object.assign(game.current, { phase: "ready", mode, run: newRun(), seed: Math.floor(Math.random() * 1e6), count: 0, play: null, caught: 0, legs: [], ground: [], handoff: false })
    camera.current.facing = 0
    sync()
  }

  /** The play about to be run, with the defense picked for it. Drawn up again if the screen changes shape before the snap. */
  const lineUp = (): LivePlay => {
    const now = game.current
    if (now.phase === "live" || now.phase === "result") return now.play!
    const { mode, seed, count, run } = now
    const { spread } = scene.current!.view
    const goal = FIELD.length - run.ballOn
    const lineup = `${seed} ${count} ${spread} ${goal} ${now.handoff}`
    if (!now.play || now.lineup !== lineup) {
      const back = runAt(seed, count)
      const plan = callPlay(playAt(seed, count), seed + count, { spread, maxZ: goal + FIELD.endZone - 1, mode, watch: watching(now) })
      Object.assign(now, { lineup, play: newPlay({ plan, goal, breaker: (seed + count) % 4, spy: spying(), luck: luckOf(seed, count), back, run: now.handoff ? planRun(back, plan, luckOf(seed, count), crowding()) : null }) })
    }
    return now.play!
  }

  const snap = () => {
    if (!scene.current) return
    Object.assign(game.current, { play: lineUp(), phase: "live" })
    game.current.heard = game.current.play
    game.current.early = null
    sound("snap")
    input.reset()
    if (game.current.handoff) input.forgetKeys()
    sync()
  }

  /** Runs it instead of passing, or goes back to the pass. */
  const change = () => {
    const now = game.current
    if (now.phase !== "ready") return
    now.handoff = !now.handoff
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
    },
    scramble: () => startRun(),
    change,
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
      if (now.mode === "hard") now.tape = remember(now.tape, playAt(now.seed, now.count), receiver)
    }
    input.letGo()
    sync()
  }

  const nextPlay = () => {
    const now = game.current
    now.run = applyPlay(now.run, now.play!.result!.outcome)
    now.count += 1
    Object.assign(now, { phase: now.run.over ? "over" : "ready", play: null, handoff: false })
    camera.current.facing = 0
    if (now.run.over) {
      endedAt.current = performance.now()
      sound("final")
    }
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
        ? (carry!.slowed > 0 ? "NOBODY CLOSE" : input.resting() ? "Let go, then drag to run" : "")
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
            <dd className="mt-1 text-sm sm:text-lg">{run.score}</dd>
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
      {(phase === "ready" || phase === "live") && !hud.carrying && (
        <div className="pointer-events-none absolute left-3 top-[6.75rem] w-32 border-4 border-[#0d1020] lg:top-3 lg:w-52 [@media(max-height:480px)]:top-3 [@media(max-height:480px)]:w-32">
          {hud.handoff ? <RunArt run={hud.handoff} /> : <PlayArt play={hud.art} />}
        </div>
      )}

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
        {phase === "ready" && (
          <div className="pixel-box inline-block text-[10px] leading-loose sm:text-xs">
            <p className="uppercase text-[#ffd166]">{hud.handoff ? runName(hud.handoff) : PLAYS[hud.art].name}</p>
            <p>{hud.handoff ? "Tap to snap, then hit the gap" : (TIPS[mode][hud.play] ?? "Tap to snap")}</p>
            {hud.handoff && hud.crowd && <p className="text-[#ff7d8a]">They expect a run</p>}
            {!hud.handoff && hud.watch.length > 0 && <p className="text-[#ff7d8a]">They&apos;re watching {hud.watch.map((i) => i + 1).join(" and ")}</p>}
            {!hud.handoff && hud.spy && <p className="text-[#ff7d8a]">They expect you to run</p>}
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

      {phase === "ready" && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={change}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs"
        >
          {hud.handoff ? "Pass instead" : "Run instead"}
          <span className="pointer-coarse:hidden"> (R)</span>
        </button>
      )}

      {/* The finger that taps it can stay down and drag to steer. */}
      {phase === "live" && !hud.carrying && !hud.handoff && (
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
      {phase === "live" && hud.carrying && hud.tip === "NOBODY CLOSE" && (
        <p className="pixel-shout pointer-events-none absolute inset-x-0 top-[40%] text-center text-sm text-[#ffd21f] sm:text-lg [@media(max-height:480px)]:top-[47%]">{hud.tip}</p>
      )}
      {phase === "live" && hud.carrying && hud.tip !== "NOBODY CLOSE" && (
        <div className="pixel-shout pointer-events-none absolute inset-x-0 text-center text-[10px] text-white sm:text-xs" style={{ top: hudBottom() }}>
          {hud.tip ? (
            <p className="text-[#ffd21f]">{hud.tip}</p>
          ) : (
            hud.hint && (
              <p className={hud.catching ? "[@media(max-height:480px)]:hidden" : ""}>
                <span className="pointer-coarse:hidden">WASD or arrows to run, Q to juke, E to spin</span>
                <span className="hidden pointer-coarse:inline">Drag to run</span>
              </p>
            )
          )}
          {hud.catching && <p className="run-cue mt-2 text-3xl text-[#ffd21f] sm:text-4xl [@media(max-height:480px)]:mt-0 [@media(max-height:480px)]:text-xl">RUN!</p>}
        </div>
      )}

      {(phase === "title" || phase === "over") && (
        <div className="absolute inset-0 flex touch-pan-y overflow-y-auto bg-[#0d1020]/60 p-3">
          <div className="pixel-box m-auto w-full max-w-md space-y-5 p-5 text-center [@media(max-height:480px)]:max-w-xl [@media(max-height:480px)]:space-y-2.5 [@media(max-height:480px)]:p-3">
            {phase === "title" ? (
              <>
                <h1 className="text-xl leading-relaxed text-[#ffd21f] sm:text-2xl">FOURTH &amp; ARSH</h1>
                <ul className="space-y-3 text-left [@media(max-height:480px)]:space-y-1.5 text-[10px] leading-relaxed sm:text-xs">
                  <li>1. Tap to snap the ball, or pick a run first</li>
                  <li>2. Tap an open receiver&apos;s number, or hold it for a fast bullet</li>
                  <li>
                    3. Nobody open? <span className="pointer-coarse:hidden">Press C and run. Q jukes, E spins</span>
                    <span className="hidden pointer-coarse:inline">Tap Scramble and drag to run</span>
                  </li>
                  <li>4. Reach the yellow line within 4 tries, or lose the ball and 15 seconds</li>
                  <li>{mode === "easy" ? "5. Throw to whoever has space around them" : "5. The defense is faster, and learns your habits"}</li>
                </ul>
                <p className="text-[10px] leading-relaxed text-[#7fe9da] pointer-coarse:hidden">
                  Keyboard: Space to snap, R to pick a run, 1 2 3 to throw, C to scramble, WASD or arrows to look and run, M for sound
                </p>
                <p className="text-[10px] leading-relaxed sm:text-xs [@media(max-height:480px)]:hidden">{DRIVE.runSeconds} seconds. Longer plays multiply your points.</p>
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
