import { describe, expect, it } from "vitest"
import { type Carry } from "./carry"
import { FIELD, type Mode, RUNS, SCRAMBLE } from "./config"
import { applyPlay, newRun } from "./drive"
import { canAct, dodge, lineAt, type LivePlay, luckOf, newPlay, playersAt, scramble, stepPlay, throwBall } from "./live-play"
import { gapAt, handoffAt, planRun, runAt } from "./handoff"
import { callPlay, playAt } from "./playcall"
import { expectsHandoff, expectsRun, rememberHandoff, rememberRun } from "./scout"
import type { Plan } from "./routes"
import type { Point } from "./throw"

const FRAME = 1 / 60
const LATE = 15 // frames, or 250 milliseconds, that players see things behind
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

const plans = new Map<string, Plan>() // drawing one up is slow, so each is made once
function handoff(seed: number, mode: Mode, spread = 0.68, { stacked = false, goal = 75 } = {}): LivePlay {
  const name = `${seed} ${mode} ${spread} ${goal}`
  const plan = plans.get(name) ?? callPlay(playAt(seed, 0), seed * 13, { spread, maxZ: goal + FIELD.endZone - 1, mode })
  plans.set(name, plan)
  const back = runAt(seed, seed % 7)
  return newPlay({ plan, goal, breaker: seed % 4, spy: false, luck: luckOf(seed, 0), back, run: planRun(back, plan, seed, stacked) })
}

type Way = "none" | "wide" | "straight" | "called" | "reads"
type Moves = "none" | "timed" | number // or a press every so many frames

/** Somebody playing it: through the called gap or the one they see open, then away from whoever is ahead. */
function playRun(from: LivePlay, way: Way, moves: Moves) {
  const seen: Carry[] = []
  const squeeze = 0.4 + from.plan.receivers[0].spread! * 0.6
  let now = from
  let steer = { x: 0, z: 0 }
  for (let frame = 0; !now.result; frame++) {
    if (now.carry) seen.push(now.carry)
    const late = seen[Math.max(0, seen.length - LATE)]
    if (late && seen.length > LATE && frame % 9 === 0 && way !== "none") {
      const { runner, defenders } = late
      if (way === "straight") steer = { x: 0, z: 1 }
      else if (way === "wide" && runner.z < 1 && Math.abs(runner.x) < 7) steer = { x: now.run!.side, z: 0.15 }
      else if (runner.z < 0.8) {
        const x = gapAt(way === "reads" ? now.run!.open : now.run!.gap, squeeze) - runner.x
        steer = { x: x / 1.5, z: Math.max(0.35, 1 - Math.abs(x) / 3) }
      } else {
        let x = 0
        for (const body of defenders) {
          const far = gap(body, runner)
          if (!body.dazed && far < 10 && body.z > runner.z - 2) x += ((runner.x - body.x) / far ** 2) * (1 - far / 10) * 3.3
        }
        steer = { x: Math.abs(runner.x) > 23.6 && x * runner.x > 0 ? -Math.sign(runner.x) * 0.2 : x, z: 1 }
      }
    }
    if (now.carry && now.carry.recharge <= 0 && moves !== "none") {
      const near = late && [...late.defenders].some((body) => !body.dazed && body.z > late.runner.z - 1 && gap(body, late.runner) < 2.3)
      if (typeof moves === "number" ? frame % moves === 0 : near && seen.length > LATE) now = dodge(now, frame % 2 ? "juke" : "spin", steer.x)
    }
    now = stepPlay(now, steer, FRAME)
  }
  const { outcome } = now.result
  return { yards: "yards" in outcome ? outcome.yards : NaN, time: now.time, end: now.carry!.end, z: now.carry!.runner.z, run: now.run! }
}
const mean = (all: number[]) => all.reduce((sum, y) => sum + y, 0) / all.length

const NOW = { x: 0, z: 0 }
const all = (mode: Mode, spread: number, more = {}) => Array.from({ length: 160 }, (_, i) => handoff(i + 1, mode, spread, more))

// Drawn up here, so no test runs out of time doing it
for (const mode of ["hard", "easy"] as const) for (const spread of [0.68, 0.42]) all(mode, spread)

describe("calling a run", () => {
  it("deals every kind before one comes back, to a gap on the side it says", () => {
    for (let seed = 0; seed < 30; seed++) for (let count = 0; count < 21; count += 7) {
      const dealt = [0, 1, 2, 3, 4, 5, 6].map((i) => runAt(seed, count + i))
      expect(new Set(dealt.map(({ kind }) => kind)).size).toBe(Object.keys(RUNS).length)
      for (const { side, gap } of dealt) expect(Math.sign(gapAt(gap, 1))).toBe(side)
    }
  })
  it("opens the called gap more often than not, and otherwise the one next to it", () => {
    const runs = all("hard", 0.68).map(({ run }) => run!)
    const works = runs.filter(({ gap, open }) => gap === open).length / runs.length
    expect(works).toBeGreaterThan(0.55)
    expect(works).toBeLessThan(0.9)
    for (const { gap, open } of runs) expect(Math.abs(gap - open)).toBeLessThanOrEqual(1)
  })
  it("can't also be thrown or scrambled", () => {
    let play = handoff(3, "hard")
    while (play.time < 0.3) play = stepPlay(play, NOW, FRAME)
    expect(canAct(play)).toBe(false)
    expect(throwBall(play, 0, false)).toBe(play)
    expect(scramble(play)).toBe(play)
  })
})

describe("the handoff", () => {
  it("moves nobody suddenly, from the snap to the tackle", () => {
    for (const spread of [0.68, 0.42]) for (let seed = 1; seed < 40; seed++) {
      let play = handoff(seed, "hard", spread)
      const everyone = (now: LivePlay) => {
        const { receivers, defenders } = playersAt(now, now.time)
        const line = now.carry ? { blockers: now.carry.blockers.filter(({ free }) => !free), rushers: now.carry.rushers } : lineAt(now, now.time)
        return [...receivers, ...defenders, ...line.blockers, ...line.rushers]
      }
      while (!play.result) {
        const before = everyone(play)
        play = stepPlay(play, { x: Math.sin(seed), z: 1 }, FRAME)
        everyone(play).forEach((at, i) => expect(gap(at, before[i])).toBeLessThan(0.35))
      }
    }
  })
  it("gives the ball to the back on time, later on a draw", () => {
    for (const from of all("easy", 0.68).slice(0, 12)) {
      let play = from
      while (!play.carry) play = stepPlay(play, NOW, FRAME)
      expect(play.time).toBeGreaterThanOrEqual(handoffAt(from.run!))
      expect(play.time).toBeLessThan(handoffAt(from.run!) + FRAME * 1.5)
    }
    expect(handoffAt({ kind: "draw", side: 1, gap: 3 })).toBeGreaterThan(handoffAt({ kind: "inside", side: 1, gap: 3 }))
  })
  it("leaves room for the runner in the open gap", () => {
    for (const spread of [0.68, 0.42]) for (const play of all("hard", spread).slice(0, 60)) {
      const middle = gapAt(play.run!.open, 0.4 + spread * 0.6)
      const { blockers, rushers } = lineAt(play, handoffAt(play.run!) + 0.7)
      for (const { x } of [...blockers, ...rushers]) expect(Math.abs(x - middle)).toBeGreaterThan(0.95)
    }
  })
  it("always ends, and is the same again when replayed", () => {
    for (const play of all("hard", 0.68).slice(0, 30)) {
      const once = playRun(play, "reads", 9)
      expect(once.time).toBeLessThan(30)
      expect(playRun(play, "reads", 9)).toEqual(once)
    }
  })
})

describe("what they remember", () => {
  const back = (yards: number) => ({ kind: "run", yards, by: "back" }) as const
  it("counts handoffs apart from scrambles", () => {
    const legs = Array.from({ length: 6 }).reduce<boolean[]>((so) => rememberRun(so, back(SCRAMBLE.good + 5)), [])
    expect(expectsRun(legs)).toBe(false)
    const scrambles = Array.from({ length: 6 }).reduce<boolean[]>((so) => rememberHandoff(so, { kind: "run", yards: 9 }), [])
    expect(expectsHandoff(scrambles, "hard")).toBe(false)
  })
  it("expects another after three in five plays, and forgets", () => {
    let ground: boolean[] = []
    for (const play of [back(2), { kind: "sack" }, back(1), back(0)] as const) ground = rememberHandoff(ground, play)
    expect(expectsHandoff(ground, "hard")).toBe(true)
    expect(expectsHandoff(ground, "easy")).toBe(false) // it takes four there
    expect(expectsHandoff(rememberHandoff(rememberHandoff(ground, back(1)), back(1)), "easy")).toBe(true)
    for (let i = 0; i < 3; i++) ground = rememberHandoff(ground, { kind: "incomplete" })
    expect(expectsHandoff(ground, "hard")).toBe(false)
  })
  it("pays triple for the yards on a handoff, and keeps the passing streak", () => {
    const run = { ...newRun(), streak: 3 }
    expect(applyPlay(run, back(6))).toEqual({ ...applyPlay(run, { kind: "run", yards: 6 }), score: 90 })
    expect(applyPlay(run, back(-3)).score).toBe(0)
    expect(applyPlay(run, back(20)).score).toBe(450)
    expect(applyPlay(run, back(6)).streak).toBe(3)
  })
})

describe.each([["hard", 0.68], ["hard", 0.42], ["easy", 0.68], ["easy", 0.42]] as const)("yards on a handoff, %s at %s", (mode, spread) => {
  const plays = all(mode, spread)
  const yards = (way: Way, moves: Moves, from = plays) => from.map((play) => playRun(play, way, moves).yards)
  const reads = yards("reads", "timed")
  const share = (runs: number[], at: number) => runs.filter((y) => y >= at).length / runs.length

  it("are about right for someone who finds the gap", () => {
    expect(mean(reads)).toBeGreaterThan(mode === "hard" ? 3.8 : 5.5)
    expect(mean(reads)).toBeLessThan(mode === "hard" ? 6 : 8.5)
    expect(share(reads, 10)).toBeGreaterThan(mode === "hard" ? 0.02 : 0.08)
    expect(share(reads, 60)).toBeLessThan(0.02)
  }, 30_000)
  it("reward finding the gap, and not pressing moves all the time", () => {
    expect(mean(reads)).toBeGreaterThan(mean(yards("straight", "none")) + 1)
    expect(mean(reads)).toBeGreaterThan(mean(yards("none", "none")) + 1)
    expect(mean(yards("reads", 9))).toBeLessThan(mean(reads) - 2)
    expect(mean(yards("wide", "timed"))).toBeLessThan(mean(reads) - 2)
  }, 30_000)
  it("are worth having on every kind of run, and close to the goal line", () => {
    for (const kind of Object.keys(RUNS)) {
      const some = yards("reads", "timed", plays.filter(({ run }) => run!.kind === kind))
      expect(share(some, 2)).toBeGreaterThan((kind === "toss" ? 0.55 : 0.7) - (mode === "hard" ? 0.1 : 0)) // a toss is all or nothing
    }
    expect(share(yards("reads", "timed", all(mode, spread, { goal: 2 })), 2)).toBeGreaterThan(mode === "hard" ? 0.55 : 0.75)
  }, 30_000)
  it("are fewer when they expect it", () => {
    expect(mean(yards("reads", "timed", all(mode, spread, { stacked: true })))).toBeLessThan(mean(reads) - 0.7)
  }, 30_000)
})
