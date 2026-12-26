"use client"

import { type PointerEvent, useEffect, useRef, useState } from "react"
import { usePixelCanvas } from "./use-pixel-canvas"
import { FIELD, THROW } from "@/lib/game/config"
import { applyPlay, newRun, type PlayOutcome, pocketSeconds, situation, tick } from "@/lib/game/drive"
import { drawBall, drawField, drawHands, drawPlayer, drawTackled, makeCrowd, makeView, project, type View } from "@/lib/game/field-art"
import { resolvePass } from "@/lib/game/pass"
import { defenderAt, defenderOnPass, PLAYS, receiverAt } from "@/lib/game/routes"
import { type Facing, makeSheet, runFrame, type Sheet, TEAMS } from "@/lib/game/sprites"
import { ballAt, type Point, type Throw, throwFromDrag } from "@/lib/game/throw"
import { QB_DEPTH } from "@/lib/game/view"

type Phase = "title" | "ready" | "live" | "result" | "over"

interface Result {
  outcome: PlayOutcome
  receiver: number // who caught it, or -1
  landing: Point | null
  touchdown: boolean
  age: number
}

const BEST_KEY = "fourth-and-arsh-best"
const ENDINGS = { time: "THAT'S THE GAME", downs: "TURNOVER ON DOWNS", interception: "PICKED OFF" }

function resultText({ outcome, touchdown }: Result) {
  if (touchdown) return "TOUCHDOWN!"
  if (outcome.kind === "complete") return outcome.yards === 1 ? "1 YARD" : `${outcome.yards} YARDS`
  return { incomplete: "INCOMPLETE", sack: "SACKED!", intercepted: "INTERCEPTED!" }[outcome.kind]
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
    pass: null as { ball: Throw; at: number } | null,
    result: null as Result | null,
    caught: 0,
  })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const pull = useRef<{ dx: number; dy: number } | null>(null)
  const startButton = useRef<HTMLButtonElement>(null)

  const [hud, setHud] = useState({ phase: "title" as Phase, run: newRun(), play: 0, text: "", caught: 0 })
  const [best, setBest] = useState(0)

  const sync = () => {
    const { phase, run, play, result, caught } = game.current
    setHud({ phase, run, play, caught, text: result ? resultText(result) : "" })
  }

  useEffect(() => {
    art.current = { us: makeSheet(TEAMS.comets), them: makeSheet(TEAMS.foxes) }
    try {
      setBest(Number(localStorage.getItem(BEST_KEY)) || 0)
    } catch {
      // Storage can be blocked. The game works without a saved best score.
    }
  }, [])

  // Keep keyboard players on the main button of each screen.
  useEffect(() => {
    if (hud.phase === "title" || hud.phase === "over") startButton.current?.focus()
  }, [hud.phase])

  const kickOff = () => {
    Object.assign(game.current, { phase: "ready", run: newRun(), play: 0, time: 0, pass: null, result: null, caught: 0 })
    sync()
  }

  const snap = () => {
    Object.assign(game.current, { phase: "live", time: 0, pass: null, result: null })
    sync()
  }

  const release = () => {
    const now = game.current
    const ball = pull.current && throwFromDrag(pull.current.dx, pull.current.dy)
    pull.current = null
    if (ball && now.phase === "live" && !now.pass) now.pass = { ball, at: now.time }
  }

  const finish = (outcome: PlayOutcome, receiver = -1, landing: Point | null = null) => {
    const now = game.current
    const touchdown = outcome.kind === "complete" && now.run.ballOn + outcome.yards >= FIELD.length
    now.phase = "result"
    now.result = { outcome, receiver, landing, touchdown, age: 0 }
    if (outcome.kind === "complete") now.caught += 1
    pull.current = null
    sync()
  }

  const nextPlay = () => {
    const now = game.current
    now.run = applyPlay(now.run, now.result!.outcome)
    now.play += 1
    Object.assign(now, { phase: now.run.over ? "over" : "ready", time: 0, pass: null, result: null })
    if (now.run.over && now.run.score > best) {
      setBest(now.run.score)
      try {
        localStorage.setItem(BEST_KEY, String(now.run.score))
      } catch {
        // Not saved, which is fine.
      }
    }
    sync()
  }

  const { canvas } = usePixelCanvas(210, (ctx, { width, height }, seconds) => {
    if (!art.current) return
    if (!scene.current || scene.current.view.width !== width || scene.current.view.height !== height) {
      const view = makeView(width, height)
      scene.current = { view, crowd: makeCrowd(width, Math.round(height * 0.2)) }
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
    const { run, pass, result } = now
    const goal = FIELD.length - run.ballOn
    const end = goal + FIELD.endZone - 1
    const keepIn = (at: Point) => ({ x: at.x, z: Math.min(end, at.z) })
    const plan = PLAYS[now.play % PLAYS.length].receivers.map((receiver) => ({ ...receiver, spread: view.spread }))
    const time = now.time + (result ? Math.min(result.age, 0.5) : 0)
    const landing = pass && { x: pass.ball.target.x, z: pass.ball.target.z - QB_DEPTH }
    const receivers = plan.map((receiver) => keepIn(receiverAt(receiver, time)))
    const defenders = plan.map((receiver) =>
      keepIn(pass && landing ? defenderOnPass(receiver, pass.at, time - pass.at, landing) : defenderAt(receiver, time)),
    )

    if (now.phase === "live") {
      if (pass && landing && now.time - pass.at >= pass.ball.flightTime) {
        const outcome = landing.z > goal + FIELD.endZone ? ({ kind: "incomplete" } as const) : resolvePass(landing, receivers, defenders)
        finish(outcome, outcome.kind === "complete" ? outcome.receiver : -1, landing)
      } else if (!pass && now.time >= pocketSeconds(run)) {
        finish({ kind: "sack" })
      }
    }

    // Draw, far to near
    const party = result?.touchdown || (result?.outcome.kind === "complete" && result.outcome.yards >= 20)
    const shake = result?.outcome.kind === "sack" && result.age < 0.35 ? Math.round(Math.sin(result.age * 80) * 4) : 0
    ctx.save()
    ctx.translate(shake, 0)
    drawField(ctx, view, crowd[Math.floor(now.clock * (party ? 8 : 2)) % 2], { ballOn: run.ballOn, toGo: run.toGo })

    // Before the snap, show where each receiver will run.
    if (now.phase === "ready") {
      plan.forEach((receiver) => {
        for (let t = 0.3; t < 3.2; t += 0.16) {
          const at = keepIn(receiverAt(receiver, t))
          const dot = project(view, at.x, 0, at.z)
          const size = Math.max(1, Math.round(dot.scale * 0.25))
          ctx.fillStyle = Math.floor(now.clock * 8 - t * 6) % 4 === 0 ? "#ffffff" : "#ffd21f"
          ctx.fillRect(Math.round(dot.x - size / 2), Math.round(dot.y), size, Math.max(1, Math.round(size / 2)))
        }
      })
    }

    const running = now.phase === "live" || (result !== null && result.age < 0.5)
    const frame = running ? runFrame(now.clock) : 0
    const facing = (from: Point, to: Point, still: Facing): Facing =>
      !running || Math.abs(to.x - from.x) < Math.abs(to.z - from.z) * 1.2 ? still : to.x > from.x ? "right" : "left"
    const people: { z: number; draw: () => void }[] = []

    receivers.forEach((spot, i) => {
      if (result?.receiver === i && result.outcome.kind === "complete" && result.landing) {
        // Run on after the catch, then get tackled or celebrate.
        const share = Math.min(1, result.age / 0.8)
        const from = Math.min(end, result.landing.z)
        const stop = Math.min(result.touchdown ? goal + 4 : result.outcome.yards, end)
        const z = from + (Math.max(from, stop) - from) * share
        const x = result.landing.x
        const jump = result.touchdown && share === 1 ? Math.abs(Math.sin(now.clock * 7)) * 1.2 : 0
        people.push({
          z: z - 2.5, // in front of anyone nearby
          draw: () =>
            share === 1 && !result.touchdown
              ? drawTackled(ctx, view, us.right[1], x, z)
              : drawPlayer(ctx, view, share === 1 ? us.down[0] : us.up[runFrame(now.clock)], x, z, jump),
        })
      } else {
        const ahead = receiverAt(plan[i], time + 0.1)
        people.push({ z: spot.z, draw: () => drawPlayer(ctx, view, us[facing(spot, ahead, "up")][frame], spot.x, spot.z) })
      }
    })
    defenders.forEach((spot, i) => {
      const ahead = defenderAt(plan[i], time + 0.1)
      const still = time < 0.5 ? "down" : "up"
      people.push({ z: spot.z, draw: () => drawPlayer(ctx, view, them[facing(spot, ahead, still)][frame], spot.x, spot.z) })
    })

    // The line: blockers get pushed back as time runs out, then one rusher breaks free.
    const pressure = pass ? Math.min(0.7, pass.at / pocketSeconds(run)) : Math.min(1, now.time / pocketSeconds(run))
    const free = Math.max(0, (pressure - 0.7) / 0.3)
    for (const [i, x] of [-3.6, 3.6].entries()) {
      const line = -0.4 - pressure * 1.6
      const lane = x * (0.75 + view.spread * 0.25)
      people.push({ z: line, draw: () => drawPlayer(ctx, view, us.up[frame], lane, line) })
      const breaks = i === now.play % 2 ? free : 0
      const rush = { x: lane * (1 - breaks * 0.8), z: line + 1.4 - breaks * 3.4 }
      people.push({ z: rush.z, draw: () => drawPlayer(ctx, view, them.down[frame], rush.x, rush.z) })
    }
    people.sort((a, b) => b.z - a.z).forEach((person) => person.draw())

    // Aiming: a dotted path and a ring where the ball will land
    const aim = now.phase === "live" && !pass && pull.current ? throwFromDrag(pull.current.dx, pull.current.dy) : null
    const target = aim ?? (result ? null : pass?.ball)
    if (target) {
      const z = target.target.z - QB_DEPTH
      ctx.fillStyle = "#ffd21f"
      for (let i = 0; i < 20; i++) {
        const angle = (i / 20) * Math.PI * 2
        const dot = project(view, target.target.x + Math.cos(angle) * 2.2, 0, z + Math.sin(angle) * 2.2)
        if (dot.scale) ctx.fillRect(Math.round(dot.x) - 1, Math.round(dot.y), 2, 2)
      }
      if (aim) {
        ctx.fillStyle = "#ffffff"
        for (let i = 2; i <= 18; i++) {
          const at = ballAt(aim, (aim.flightTime * i) / 18)
          const dot = project(view, at.x, at.y, at.z - QB_DEPTH)
          const size = i < 6 ? 3 : 2
          if (dot.scale) ctx.fillRect(Math.round(dot.x - size / 2), Math.round(dot.y - size / 2), size, size)
        }
      }
    }
    if (pass && !result) {
      const at = ballAt(pass.ball, Math.min(now.time - pass.at, pass.ball.flightTime))
      drawBall(ctx, view, at.x, at.y, at.z - QB_DEPTH, now.clock)
    }

    const drawn = pull.current
    const power = drawn ? Math.min(1, Math.hypot(drawn.dx, drawn.dy) / THROW.fullDrag) : 0
    const sway = now.phase === "live" ? Math.round(Math.sin(now.clock * 10)) : 0
    drawHands(ctx, view, power, drawn ? -drawn.dx * 4 : 0, !pass, sway)

    // How long until the sack
    if (now.phase === "live" && !pass) {
      const left = 1 - now.time / pocketSeconds(run)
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
    ctx.restore()
  })

  const shareOf = (event: PointerEvent) => {
    if (!drag.current) return null
    const height = event.currentTarget.clientHeight
    return { dx: (event.clientX - drag.current.x) / height, dy: (event.clientY - drag.current.y) / height }
  }

  // Keyboard: Space snaps and throws, arrows aim.
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("button, a")) return
      const { phase, pass } = game.current
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault()
        if (event.repeat) return
        if (phase === "ready") {
          snap()
          pull.current = { dx: 0, dy: 0.12 }
        } else if (phase === "live") release()
        return
      }
      const nudge = { ArrowUp: [0, 0.012], ArrowDown: [0, -0.012], ArrowLeft: [0.012, 0], ArrowRight: [-0.012, 0] }[event.key]
      if (!nudge) return
      event.preventDefault()
      if (phase !== "live" || pass) return
      const from = pull.current ?? { dx: 0, dy: 0.12 }
      pull.current = {
        dx: Math.max(-0.3, Math.min(0.3, from.dx + nudge[0])),
        dy: Math.max(0.05, Math.min(THROW.fullDrag, from.dy + nudge[1])),
      }
    }
    window.addEventListener("keydown", keys)
    return () => window.removeEventListener("keydown", keys)
  })

  const { phase, run } = hud
  const clock = Math.ceil(run.secondsLeft)
  const good = hud.text === "TOUCHDOWN!" || hud.text.includes("YARD")

  return (
    <div
      className="absolute inset-0 touch-none select-none overflow-hidden"
      onPointerDown={(event) => {
        if (phase !== "ready" && phase !== "live") return
        event.currentTarget.setPointerCapture(event.pointerId)
        if (phase === "ready") {
          ;(document.activeElement as HTMLElement | null)?.blur()
          snap()
        }
        drag.current = { x: event.clientX, y: event.clientY }
      }}
      onPointerMove={(event) => {
        if (drag.current) pull.current = shareOf(event)
      }}
      onPointerUp={(event) => {
        if (!drag.current) return
        pull.current = shareOf(event)
        drag.current = null
        release()
      }}
      onPointerCancel={() => {
        drag.current = null
        pull.current = null
      }}
    >
      <canvas ref={canvas} role="img" aria-label="Football field from the quarterback's view" className="[image-rendering:pixelated]" />

      {phase !== "title" && (
        <dl className="pixel-box pointer-events-none absolute left-1/2 top-3 grid w-[min(94%,34rem)] -translate-x-1/2 grid-cols-3 gap-y-2 text-center text-[10px] sm:text-xs">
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

      <div role="status" className="pointer-events-none absolute inset-x-0 top-[30%] px-4 text-center">
        {phase === "result" && (
          <p className={`pixel-shout text-2xl sm:text-4xl ${good ? "text-[#ffd21f]" : "text-[#ff7d8a]"}`}>{hud.text}</p>
        )}
        {phase === "ready" && (
          <div className="pixel-box mx-auto inline-block text-[10px] leading-loose sm:text-xs">
            <p className="uppercase text-[#ffd166]">{PLAYS[hud.play % PLAYS.length].name}</p>
            <p>Press, pull back, let go</p>
          </div>
        )}
      </div>

      {(phase === "title" || phase === "over") && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0d1020]/60 p-4">
          <div className="pixel-box w-full max-w-md space-y-5 p-5 text-center">
            {phase === "title" ? (
              <>
                <h1 className="text-xl leading-relaxed text-[#ffd21f] sm:text-2xl">FOURTH &amp; ARSH</h1>
                <ul className="space-y-3 text-left text-[10px] leading-relaxed sm:text-xs">
                  <li>1. Press anywhere to snap the ball</li>
                  <li>2. Pull back to aim, like a slingshot</li>
                  <li>3. Let go to throw to a teal player</li>
                </ul>
                <p className="text-[10px] leading-relaxed text-[#7fe9da] pointer-coarse:hidden">
                  Keyboard: Space to snap, arrows to aim, Space to throw
                </p>
                <p className="text-[10px] leading-relaxed sm:text-xs">You have 75 seconds. Score as much as you can.</p>
              </>
            ) : (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">{ENDINGS[run.over ?? "time"]}</h1>
                <p className="text-3xl">{run.score}</p>
                <p className="text-[10px] leading-loose sm:text-xs">
                  Touchdowns: {run.touchdowns}
                  <br />
                  Passes caught: {hud.caught}
                  <br />
                  Your best: {Math.max(best, run.score)}
                </p>
              </>
            )}
            <div className="flex flex-col gap-3 text-xs sm:text-sm">
              <button ref={startButton} type="button" onClick={kickOff} className="pixel-button">
                {phase === "title" ? "Kick off" : "Play again"}
              </button>
              <button type="button" onClick={onExit} className="p-2 text-[10px] underline underline-offset-4 sm:text-xs">
                Back to town
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
