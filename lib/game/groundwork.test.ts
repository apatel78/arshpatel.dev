import { describe, expect, it } from "vitest"
import { type Carry, type Move, makeMove, stepCarry, yardsRun } from "./carry"
import type { Mode } from "./config"
import { defendersAt } from "./coverage"
import { type Downs, downName, type PlayOutcome, yardLine } from "./downs"
import { applyPlay, newRun, type Run, tick } from "./drive"
import { type PassResult, resolvePass, settlePass } from "./pass"
import { callPlay, playAt, setUp } from "./playcall"
import { pocketAt } from "./pocket"
import { type Plan, PLAYS } from "./routes"
import { startScramble } from "./scramble"
import { type Point, throwTo } from "./throw"

// Records exactly what the rules did before the Step 1 refactor. These aren't about what's right, only about nothing changing:
// if one fails during a refactor, the refactor changed the game. Update the numbers only when the change is on purpose.

const situation = (at: Downs) => `${downName(at)} at ${yardLine(at.ballOn)}`

/** A short fingerprint of anything, with numbers rounded to a thousandth of a yard or second. */
function print(value: unknown) {
  const text = JSON.stringify(value, (_, v) => (typeof v === "number" ? Math.round(v * 1000) / 1000 + 0 : v === undefined ? null : v))
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return (hash >>> 0).toString(16).padStart(8, "0")
}

/** A fixed random source of its own, so it doesn't depend on the code being tested. */
function rolls(seed: number) {
  let state = seed >>> 0
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
}

/** Hands out these rolls in order, and fails if more are asked for. */
function exactly(...values: number[]) {
  const left = [...values]
  const random = () => {
    if (!left.length) throw new Error("asked for more rolls than expected")
    return left.shift()!
  }
  return { random, left }
}

const complete = (yards: number): PlayOutcome => ({ kind: "complete", yards })
const ran = (yards: number): PlayOutcome => ({ kind: "run", yards })
const incomplete: PlayOutcome = { kind: "incomplete", why: "off target" }
const sack: PlayOutcome = { kind: "sack" }
const picked: PlayOutcome = { kind: "intercepted" }

describe("downs, score and clock", () => {
  /** What the scoreboard says after each play: situation, score, touchdowns, streak, seconds left, and whether it's over. */
  const scoreboard = (plays: PlayOutcome[], start: Partial<Run> = {}, seconds = 0) => {
    let run: Run = { ...newRun(), secondsLeft: 75, ...start }
    return plays.map((play) => {
      run = applyPlay(tick(run, seconds), play)
      return [situation(run), run.score, run.touchdowns, run.streak, run.secondsLeft, run.over ? "over" : ""].join(" / ")
    })
  }

  it("starts the same", () => {
    expect(newRun()).toEqual({ ballOn: 25, down: 1, toGo: 10, score: 0, touchdowns: 0, streak: 0, plays: 0, secondsLeft: 135, over: false })
  })
  it("a drive with a streak, a big play and a touchdown", () => {
    expect(scoreboard([complete(4), complete(6), complete(15), sack, ran(20), complete(9), complete(40), ran(-3)], {}, 2.5)).toEqual([
      "2nd & 6 at OWN 29 / 20 / 0 / 1 / 70.5 / ",
      "1st & 10 at OWN 35 / 61 / 0 / 2 / 66 / ",
      "1st & 10 at 50 / 196 / 0 / 3 / 61.5 / ",
      "2nd & 16 at OWN 44 / 171 / 0 / 0 / 54 / ",
      "1st & 10 at OPP 36 / 321 / 0 / 0 / 49.5 / ",
      "2nd & 1 at OPP 27 / 366 / 0 / 1 / 45 / ",
      "1st & 10 at OWN 25 / 1663 / 1 / 2 / 40.5 / ",
      "2nd & 13 at OWN 22 / 1663 / 1 / 2 / 36 / ",
    ])
  })
  it("streaks grow to six and stop, runs keep them, misses end them", () => {
    expect(scoreboard([...Array(7).fill(complete(5)), ran(5), complete(5), incomplete, complete(5)])).toEqual([
      "2nd & 5 at OWN 30 / 25 / 0 / 1 / 73 / ",
      "1st & 10 at OWN 35 / 59 / 0 / 2 / 71 / ",
      "2nd & 5 at OWN 40 / 89 / 0 / 3 / 69 / ",
      "1st & 10 at OWN 45 / 130 / 0 / 4 / 67 / ",
      "2nd & 5 at 50 / 165 / 0 / 5 / 65 / ",
      "1st & 10 at OPP 45 / 212 / 0 / 6 / 63 / ",
      "2nd & 5 at OPP 40 / 250 / 0 / 6 / 61 / ",
      "1st & 10 at OPP 35 / 281 / 0 / 6 / 59 / ",
      "2nd & 5 at OPP 30 / 319 / 0 / 6 / 57 / ",
      "3rd & 5 at OPP 30 / 319 / 0 / 0 / 55 / ",
      "1st & 10 at OPP 25 / 350 / 0 / 1 / 53 / ",
    ])
  })
  it("interceptions and fumbles cost 15 seconds and the field position", () => {
    expect(scoreboard([complete(12), picked, { kind: "fumbled", yards: 9 }, picked, picked, picked])).toEqual([
      "1st & 10 at OWN 37 / 90 / 0 / 1 / 73 / ",
      "1st & 10 at OWN 30 / -10 / 0 / 0 / 58 / ",
      "1st & 10 at OWN 30 / -110 / 0 / 0 / 43 / ",
      "1st & 10 at OWN 30 / -210 / 0 / 0 / 28 / ",
      "1st & 10 at OWN 30 / -310 / 0 / 0 / 13 / ",
      "1st & 10 at OWN 30 / -410 / 0 / 0 / 0 / over",
    ])
  })
  it("sacks and losses near the goal line stop at the 1", () => {
    expect(scoreboard([sack, sack, ran(-9), incomplete], { ballOn: 5 })).toEqual([
      "2nd & 14 at OWN 1 / -25 / 0 / 0 / 70 / ",
      "3rd & 14 at OWN 1 / -50 / 0 / 0 / 65 / ",
      "4th & 14 at OWN 1 / -50 / 0 / 0 / 63 / ",
      "1st & 10 at OWN 30 / -125 / 0 / 0 / 48 / ",
    ])
  })
  it("near the other goal line", () => {
    expect(scoreboard([ran(4), complete(2), sack, complete(30)], { ballOn: 91, toGo: 9 })).toEqual([
      "2nd & goal at OPP 5 / 20 / 0 / 0 / 73 / ",
      "3rd & goal at OPP 3 / 30 / 0 / 1 / 71 / ",
      "4th & goal at OPP 9 / 5 / 0 / 0 / 66 / ",
      "1st & 10 at OWN 25 / 1061 / 1 / 1 / 64 / ",
    ])
  })
  it("loses the ball and 15 seconds on a failed fourth down, and plays on", () => {
    expect(scoreboard([complete(3), incomplete, sack, complete(12), complete(80)])).toEqual([
      "2nd & 7 at OWN 28 / 15 / 0 / 1 / 73 / ",
      "3rd & 7 at OWN 28 / 15 / 0 / 0 / 71 / ",
      "4th & 13 at OWN 22 / -10 / 0 / 0 / 66 / ",
      "1st & 10 at OWN 30 / -85 / 0 / 0 / 51 / ",
      "1st & 10 at OWN 25 / 1965 / 1 / 1 / 49 / ",
    ])
  })
  it("runs out of time, with the last play counting", () => {
    expect(scoreboard([complete(8), ran(15), complete(5)], { secondsLeft: 5 }, 1.5)).toEqual([
      "2nd & 2 at OWN 33 / 40 / 0 / 1 / 1.5 / ",
      "1st & 10 at OWN 48 / 153 / 0 / 1 / 0 / over",
      "1st & 10 at OWN 48 / 153 / 0 / 1 / 0 / over",
    ])
    expect(scoreboard([complete(75)], { secondsLeft: 1 })).toEqual(["1st & 10 at OWN 25 / 2125 / 1 / 1 / 0 / over"])
    expect(scoreboard([incomplete], { secondsLeft: 1, down: 4 })).toEqual(["1st & 10 at OWN 30 / -75 / 0 / 0 / 0 / over"])
    expect(tick({ ...newRun(), secondsLeft: 0.01 }, 1)).toMatchObject({ secondsLeft: 0, over: false })
  })
  it("300 random runs", () => {
    const random = rolls(1)
    const all = Array.from({ length: 300 }, () => {
      let run = newRun()
      const seen: unknown[] = []
      while (!run.over) {
        const kind = random()
        const yards = Math.floor(random() * 34) - 4
        run = applyPlay(tick(run, random() * 4), kind < 0.5 ? complete(yards) : kind < 0.75 ? ran(yards) : kind < 0.87 ? incomplete : kind < 0.96 ? sack : picked)
        seen.push(run, situation(run))
      }
      return seen
    })
    expect(print(all)).toBe("29bc7342")
  })
})

/** Everything a plan decides, and where it puts the defenders. */
const planPrint = (plan: Plan) => print([plan, [0, 0.7, 1.4, 2.1, 2.8].map((t) => defendersAt(plan.receivers, plan.defense, t))])

const FIRST = PLAYS.slice(0, 20) // the plays there were when these numbers were taken

describe("play calling", () => {
  it("the order of the plays", () => {
    expect(Array.from({ length: 12 }, (_, i) => playAt(7, i))).toEqual([12, 16, 2, 17, 10, 3, 11, 21, 4, 0, 14, 1])
    expect(print(Array.from({ length: 200 }, (_, seed) => Array.from({ length: 45 }, (_, i) => playAt(seed * 4999, i))))).toBe("6525c3f8")
  })
  it("one defense drawn up from a seed", () => {
    expect(print(FIRST.flatMap((_, play) => (["man", "blitz", "manHelp", "cover3", "cover2"] as const).map((call) => planPrint(setUp(play, call, play * 77 + 5, { spread: 0.68 })))))).toBe("594a73c0")
  })
  const calls = (mode: Mode, watch: number[], spread: number, maxZ: number, plays = FIRST.map((_, i) => i)) =>
    plays.map((play) => callPlay(play, play * 7919 + 3, { mode, watch, spread, maxZ }))
  it("the defense picked for every play, in each mode", () => {
    const easy = calls("easy", [], 0.68, 84)
    const hard = calls("hard", [], 0.42, 84)
    expect(easy.slice(0, 8).map((plan) => plan.defense.name)).toEqual(["Blitz", "Cover 6 zone", "Cover 4 zone", "Man", "Man", "Cover 3 zone", "Cover 3 zone", "Cover 6 zone"])
    expect([easy, hard].map((plans) => print(plans.map(planPrint)))).toEqual(["f5ce1ce3", "c4d53e31"])
  }, 30_000)
  it("the defense picked near the goal line, and when they're watching someone", () => {
    const some = [0, 3, 6, 9, 12, 15, 18] // these are slower to pick
    expect([calls("easy", [], 0.68, 14, some), calls("hard", [1], 0.68, 84, some), calls("hard", [2], 0.42, 30, some)].map((plans) => print(plans.map(planPrint)))).toEqual(["96670c7d", "60712b3e", "6f4759aa"])
  }, 30_000)
})

describe("passes", () => {
  const at = (x: number, z: number): Point => ({ x, z })
  const far = at(-20, 40)
  /** The result, and how many of the rolls were left over. */
  const resolve = (values: number[], target: Point, receiver: Point, defender: Point, short = 0) => {
    const { random, left } = exactly(...values)
    return [resolvePass(target, [far, receiver], [far, far, defender], { random, short }), left.length]
  }
  it("uses its rolls in this order: caught, or stolen", () => {
    expect([
      resolve([0.99, 0.5], at(5, 10), at(5, 10), at(5, 14)), // open: yards after the catch come from running now, so the second roll is left over
      resolve([0.99, 1], at(5, 10), at(5, 10), at(5, 30)),
      resolve([0.3, 0.5], at(5, 10), at(5, 10), at(5, 10.8)), // contested, caught
      resolve([0.6, 0.05], at(5, 10), at(5, 10), at(5, 10.8)), // contested, stolen
      resolve([0.6, 0.5], at(5, 10), at(5, 10), at(5, 10.8)), // contested, broken up
      resolve([0.6, 0.5], at(5, 10), at(5, 11.2), at(5, 20)), // a dive that misses
      resolve([0.2, 0.5], at(5, 10), at(5, 11.2), at(5, 20)), // a dive that doesn't
      resolve([0.1, 0.5], at(5, 10), at(5, 20), at(5, 10.2)), // only the defender is there, so there is no catch roll
      resolve([0.6, 0.4], at(5, 10), at(5, 10), at(5, 10.4), 1), // underthrown
      resolve([0.6, 0.1], at(5, 10), at(5, 10), at(5, 10.4), 1),
      resolve([0.6, 0.1], at(27, 10), at(27, 10), at(5, 10)), // out of bounds needs no rolls
    ].map((x) => JSON.stringify(x))).toEqual([
      '[{"kind":"complete","receiver":1,"dive":false},1]',
      '[{"kind":"complete","receiver":1,"dive":false},1]',
      '[{"kind":"complete","receiver":1,"dive":false},1]',
      '[{"kind":"intercepted","defender":2},0]',
      '[{"kind":"incomplete","why":"broken up"},0]',
      '[{"kind":"incomplete","why":"off target"},0]',
      '[{"kind":"complete","receiver":1,"dive":true},1]',
      '[{"kind":"intercepted","defender":2},1]',
      '[{"kind":"incomplete","why":"underthrown"},0]',
      '[{"kind":"intercepted","defender":2},0]',
      '[{"kind":"incomplete","why":"out of bounds"},2]',
    ])
  })
  // Each throw has its own rolls, as in the game. These numbers last changed when deep zones, the corner and the flat were fixed.
  it("every play, receiver and kind of throw, with fixed rolls", () => {
    const counts: Record<string, number> = {}
    const all: unknown[] = []
    FIRST.forEach((_, play) => {
      const plan = setUp(play, (["man", "blitz", "manHelp", "cover3", "cover2"] as const)[play % 5], play, { spread: 0.68, maxZ: 60 })
      for (const receiver of [0, 1, 2]) for (const touch of ["bullet", "lob"] as const) for (const [time, hurry] of [[0.8, 0], [1.6, 0], [2.4, 0], [2.7, 0.9]]) {
        const { result, at } = settlePass(plan, throwTo(plan, receiver, time, touch, hurry), { random: rolls(all.length * 7919) })
        const name = result.kind === "incomplete" ? result.why : result.kind
        counts[name] = (counts[name] ?? 0) + 1
        all.push([name, result.kind === "complete" ? result.receiver : result.kind === "intercepted" ? result.defender : -1, at])
      }
    })
    expect(counts).toEqual({ intercepted: 98, "broken up": 275, complete: 93, underthrown: 14 })
    expect(print(all)).toBe("73b192d7")
  })
  it("a ball thrown past a defender is stolen, tipped or gets through, in that order", () => {
    // The first throw found with someone in the way
    const throws = FIRST.flatMap((_, play) => {
      const plan = setUp(play, "cover3", play, { spread: 0.68 })
      return [0, 1, 2].map((receiver) => ({ plan, flight: throwTo(plan, receiver, 1.6, "bullet") }))
    })
    const lane = throws.find(({ plan, flight }) => settlePass(plan, flight, { random: () => 0.9 }).at < flight.time)!
    const settle = (...values: number[]) => {
      const { result, at } = settlePass(lane.plan, lane.flight, exactly(...values))
      return `${JSON.stringify(result satisfies PassResult)} at ${at.toFixed(2)}`
    }
    expect([settle(0.24), settle(0.26), settle(0.94), settle(0.96, 0, 0), settle(0.96, 0.999, 0.999)]).toEqual([
      '{"kind":"intercepted","defender":1} at 0.60',
      '{"kind":"incomplete","why":"broken up"} at 0.60',
      '{"kind":"incomplete","why":"broken up"} at 0.60',
      '{"kind":"complete","receiver":0,"dive":false} at 0.68',
      '{"kind":"incomplete","why":"broken up"} at 0.68',
    ])
  })
})

describe("running with the ball", () => {
  interface Moment { until: number; x: number; z: number; move?: Move }
  /** Runs one real play at 60 steps a second. Each moment is a direction held until a time, with a move at its start. */
  function carry(moments: Moment[], { play = 0, mode = "easy" as Mode, spy = false, goal = 75, snap = 0.6, loose = -1 } = {}) {
    const plan = setUp(play, play % 3 === 1 ? "blitz" : "man", play, { spread: 0.68, mode })
    const line = pocketAt(snap / 2.9, loose, snap)
    let run: Carry = startScramble({ x: 0, z: -5 }, {
      defenders: defendersAt(plan.receivers, plan.defense, snap), rushers: line.rushers, blockers: line.blockers, mode, spy, loose,
      blitzers: plan.defense.jobs.flatMap((job, i) => (job.kind === "rush" ? [i] : [])),
    })
    const path: unknown[] = []
    let i = -1
    for (let step = 0; step < 900 && !run.end; step++) {
      const time = step / 60
      const now = Math.max(0, moments.findIndex(({ until }) => time < until))
      if (now !== i && moments[now].move) run = makeMove(run, moments[now].move!, moments[now].x)
      i = now
      run = stepCarry(run, moments[now], defendersAt(plan.receivers, plan.defense, snap + time), goal, 1 / 60)
      path.push([run.runner, run.defenders, run.rushers, run.move && { kind: run.move.kind, side: run.move.side, left: run.move.left }, run.recharge, run.tired])
    }
    const fixed = (n: number) => (Math.round(n * 1000) / 1000).toFixed(3)
    return `${run.end} at ${fixed(run.runner.x)}, ${fixed(run.runner.z)} after ${fixed(run.elapsed)} s, ${yardsRun(run, goal)} yards, ${print(path)}`
  }
  const end = 99
  it("straight ahead, around the end and out of bounds", () => {
    expect([
      carry([{ until: end, x: 0, z: 1 }]),
      carry([{ until: 0.6, x: 1, z: 0 }, { until: end, x: 0.5, z: 1 }]),
      carry([{ until: 0.6, x: -1, z: 0 }, { until: end, x: -0.5, z: 1 }], { mode: "hard", play: 2 }),
      carry([{ until: end, x: 1, z: 0.15 }], { play: 3 }),
      carry([{ until: end, x: -1, z: 0.4 }], { play: 5, mode: "hard" }),
      carry([{ until: end, x: 0, z: 0 }], { play: 6 }),
    ]).toEqual([
      "tackled at -0.650, -0.887 after 0.950 s, -1 yards, 48a0b915",
      "tackled at 8.349, 3.184 after 2.067 s, 3 yards, 3eddda36",
      "tackled at -9.150, 4.785 after 2.333 s, 5 yards, 776f0888",
      "out at 26.707, -0.994 after 4.567 s, -1 yards, 6e5f610c",
      "tackled at -21.881, 3.752 after 3.850 s, 4 yards, 848b53b6",
      "tackled at 0.000, -5.000 after 2.983 s, -5 yards, 0551a9e2",
    ])
  })
  it("with jukes and spins", () => {
    expect([
      carry([{ until: 0.5, x: 1, z: 0 }, { until: 1.3, x: 0.4, z: 1 }, { until: 2, x: -1, z: 1, move: "juke" }, { until: end, x: 0, z: 1 }]),
      carry([{ until: 0.5, x: 1, z: 0 }, { until: 1.3, x: 0.4, z: 1 }, { until: end, x: 0, z: 1, move: "spin" }]),
      carry([{ until: 0.4, x: -1, z: 0 }, { until: 0.8, x: -0.4, z: 1 }, { until: 1.7, x: 0, z: 1, move: "spin" }, { until: end, x: 1, z: 1, move: "juke" }], { play: 2, mode: "hard" }),
      carry([{ until: 0.4, x: 1, z: 0 }, { until: 0.8, x: 0.3, z: 1 }, { until: 3.2, x: 0, z: 1, move: "juke" }, { until: end, x: 0, z: 1, move: "spin" }], { play: 9 }),
    ]).toEqual([
      "tackled at 0.043, 4.221 after 2.300 s, 4 yards, dca2037e",
      "tackled at 5.422, 3.438 after 2.050 s, 3 yards, 103bbebb",
      "tackled at 0.659, 4.743 after 2.650 s, 5 yards, bd8807fe",
      "tackled at -0.162, 4.461 after 2.000 s, 4 yards, 55a9dd1d",
    ])
  })
  it("when they expect it, against a blitz, with a rusher loose, and at the goal line", () => {
    expect([
      carry([{ until: end, x: 0.3, z: 1 }], { mode: "hard", spy: true }),
      carry([{ until: end, x: -0.6, z: 1 }], { play: 1, mode: "hard" }),
      carry([{ until: end, x: -0.6, z: 1 }], { play: 4, snap: 2.5, loose: 3 }),
      carry([{ until: 0.5, x: 1, z: 0 }, { until: end, x: 0.4, z: 1 }], { goal: 3 }),
      carry([{ until: 0.5, x: 1, z: 0 }, { until: end, x: 0.1, z: 1 }], { goal: 7, mode: "hard", play: 2 }),
    ]).toEqual([
      "tackled at 1.205, -0.982 after 0.750 s, -1 yards, 2bc082fc",
      "tackled at -3.058, -1.098 after 1.017 s, -1 yards, 5842065b",
      "tackled at -1.372, -2.203 after 0.617 s, -2 yards, cddb2d8b",
      "score at 6.876, 3.102 after 1.917 s, 3 yards, d0108e45",
      "tackled at 4.363, -1.622 after 1.200 s, -2 yards, 7ff55563",
    ])
  })
  it("150 runs with random steering and moves", () => {
    const random = rolls(3)
    const ends: Record<string, number> = {}
    const all = Array.from({ length: 150 }, (_, n) => {
      const wide = n % 3 ? null : n % 2 ? 1 : -1 // every third one heads for a sideline
      const moments = [0.5, 1, 1.5, 2, 3, 4, end].map((until): Moment => {
        const move = random()
        return { until, x: wide ?? random() * 2 - 1, z: random() * 1.4 - 0.2, move: move < 0.2 ? "juke" : move < 0.4 ? "spin" : undefined }
      })
      const result = carry(moments, { play: n % 20, mode: n % 2 ? "hard" : "easy", spy: n % 6 === 1, goal: n % 5 ? 75 : 1, loose: n % 4 ? -1 : n % 3 })
      const how = result.split(" ")[0]
      ends[how] = (ends[how] ?? 0) + 1
      return result
    })
    expect([ends, print(all)]).toEqual([{ tackled: 140, score: 8, out: 2 }, "4e8b0417"])
  })
})
