import { describe, expect, it } from "vitest"
import { makeMove, readyFor, startCarry, stepCarry } from "./carry"
import { BACK, CATCH_RUN, FUMBLE, MODES, SCRAMBLE, THROW } from "./config"
import { advance } from "./downs"
import { aimAt, canAct, dodge, type LivePlay, luckOf, newPlay, pocketOf, scramble, SETTLE, stepPlay, throwBall } from "./live-play"
import { settlePass } from "./pass"
import { callPlay, playAt } from "./playcall"
import { PLAYS } from "./routes"

const ahead = { x: 0, z: 1 }
const lineUp = (seed: number, count = 0, goal = 75) =>
  newPlay({ plan: callPlay(playAt(seed, count), seed + count, { spread: 0.68, maxZ: goal + 9, mode: "easy" }), goal, breaker: (seed + count) % 4, spy: false, luck: luckOf(seed, count) })

/** Steps until a time, or until the result. */
function until(play: LivePlay, time: number) {
  let now = play
  while (!now.result && now.time < time) now = stepPlay(now, ahead, 1 / 60)
  return now
}
const toss = (play: LivePlay, receiver: number, time: number) => until(throwBall(until(play, time), receiver, false), 20)

describe("a juke or a spin", () => {
  it.each([["easy", 0.1], ["hard", 0.2]] as const)("fails about as often as it should on %s", (mode, share) => {
    expect(MODES[mode].fails).toBe(share)
    const base = scramble(until(lineUp(1), 0.5))
    const play = { ...base, plan: { ...base.plan, defense: { ...base.plan.defense, mode } } }
    // The first, second and third move of a play, over many plays
    for (const moves of [0, 1, 2]) {
      let failed = 0
      for (let seed = 0; seed < 400; seed++) for (let count = 0; count < 10; count++)
        if (dodge({ ...play, luck: luckOf(seed, count), carry: { ...play.carry!, moves } }, "juke", 1).carry!.move!.failed) failed++
      expect(Math.abs(failed / 4000 - share)).toBeLessThan(0.02)
    }
  })
  it("runs all the way when it fails, and then the closest defender makes the tackle", () => {
    for (const style of [SCRAMBLE, { ...CATCH_RUN, chaseTired: undefined }, { ...BACK, chaseTired: undefined }]) for (const kind of ["juke", "spin"] as const) for (const side of [-1, 1]) for (const [x, z] of [[0, 2], [1.5, 1], [-1.5, 1], [0.5, -1.5], [1.5, 1.4]]) {
      const facing = { ...startCarry(style, { runner: { x: 0, z: 0, vz: 5 }, defenders: [{ x, z }, { x: 15, z: 20 }], rushers: [], blockers: [], notice: [0, 0], shed: [], speed: 6 }), elapsed: 1 }
      let run = makeMove(facing, kind, side, true)
      expect(run.reader).toBe(0)
      let last = run
      for (let i = 0; !run.end && i < 60; i++) {
        last = run
        run = stepCarry(run, ahead, [], 75, 1 / 60)
        const [was, is] = [last.defenders[0], run.defenders[0]]
        expect(Math.hypot(is.x - was.x, is.z - was.z)).toBeLessThan(0.3) // nobody jumps
        if (run.end) expect(run.move).toBeNull()
      }
      expect(run.end).toBe("tackled")
      expect(run.elapsed - 1).toBeLessThan(style[kind].lasts + 0.35)
      if (kind === "juke") expect(Math.abs(run.runner.x)).toBeGreaterThan(1.2) // the whole sidestep
    }
  })
  it("always runs all the way, whoever is close and wherever they are", () => {
    for (const style of [SCRAMBLE, { ...CATCH_RUN, chaseTired: undefined }, { ...BACK, chaseTired: undefined }]) for (const kind of ["juke", "spin"] as const) for (const failed of [true, false])
      for (const spots of [[{ x: 0, z: 0.9 }], [{ x: 0.9, z: 0 }, { x: -0.9, z: 0 }, { x: 0, z: 1 }], [{ x: 0, z: 30 }]]) {
        const start = startCarry(style, { runner: { x: 0, z: 0, vz: 5 }, defenders: spots, rushers: spots, blockers: [{ x: 0.3, z: 0.8 }], notice: spots.map(() => 0), shed: spots.map(() => 0), speed: 6 })
        let run = makeMove({ ...start, elapsed: 1 }, kind, 1, failed)
        expect(run.move?.kind).toBe(kind)
        for (let t = 0; t < style[kind].lasts - 0.02; t += 1 / 60) {
          expect(run.end).toBeNull()
          expect(run.move?.kind).toBe(kind)
          run = stepCarry(run, ahead, [], 75, 1 / 60)
        }
      }
  })
  it("is ready exactly when the bar is full, also after a wasted one", () => {
    const alone = { ...startCarry({ ...CATCH_RUN, chaseTired: undefined }, { runner: { x: 0, z: 0 }, defenders: [{ x: 0, z: 40 }], rushers: [], blockers: [], notice: [99], shed: [], speed: 6, recharge: 0.6 }) }
    expect(readyFor(alone)).toBe(0)
    let run = makeMove({ ...alone, recharge: 0 }, "juke", 1)
    let last = 0
    for (let i = 0; i < 600 && run.recharge > 0; i++) {
      const ready = readyFor(run)
      expect(ready).toBeGreaterThanOrEqual(last)
      expect(ready).toBeLessThan(1)
      expect(makeMove(run, "spin", 1)).toBe(run)
      last = ready
      run = stepCarry(run, { x: 0, z: 0 }, [], 75, 1 / 60)
    }
    expect(readyFor(run)).toBe(1)
    expect(makeMove(run, "spin", 1).move?.kind).toBe("spin")
  })
  it("still beats that defender when it works", () => {
    const facing = startCarry(SCRAMBLE, { runner: { x: 0, z: 0, vz: 6 }, defenders: [{ x: 0, z: 2 }], rushers: [], blockers: [], notice: [0], shed: [], speed: 6 })
    for (const kind of ["juke", "spin"] as const) {
      let run = makeMove(facing, kind, 1)
      expect(run.reader).toBe(-1)
      for (let i = 0; i < 36; i++) run = stepCarry(run, ahead, [], 75, 1 / 60)
      expect(run.end).toBeNull()
    }
  })
})

describe("a deep throw", () => {
  it("comes up short about 5% more often, and a shorter one never does", () => {
    const count = { deep: 0, weak: 0 }
    for (let seed = 1; seed <= 40; seed++) {
      const play = until(lineUp(seed), 1.6)
      if (!canAct(play)) continue
      for (const receiver of [0, 1, 2]) {
        const good = aimAt(play, receiver, false)
        for (let luck = 0; luck < 300; luck++) {
          const { flight } = throwBall({ ...play, luck: luckOf(seed, luck) }, receiver, false).pass!
          const missing = good.target.z - flight.target.z
          if (good.target.z < THROW.weak.from) expect(missing).toBe(0)
          else {
            count.deep++
            if (missing > 0) {
              count.weak++
              expect(missing).toBeGreaterThan(3)
              expect(flight.short).toBe(1)
            }
          }
        }
      }
    }
    expect(count.deep).toBeGreaterThan(3000)
    expect(Math.abs(count.weak / count.deep - 0.05)).toBeLessThan(0.012)
  })
})

describe("a fumble", () => {
  it("happens now and then on a tackle or a sack, more often after a failed move, and never out of bounds or on a score", () => {
    const base = scramble(until(lineUp(1), 0.5))
    const one = { x: 0, z: 5, vx: 0, vz: 0 }
    const ending = (change: object) => ({ ...base, carry: { ...base.carry!, runner: one, elapsed: 5, defenders: [one], notice: [0], rushers: [], blockers: [], ...change } })
    const rate = (from: LivePlay) => {
      let loose = 0
      for (let i = 0; i < 4000; i++) if (stepPlay({ ...from, luck: luckOf(i, i % 9) }, ahead, 1 / 60).result!.outcome.kind === "fumbled") loose++
      return loose / 4000
    }
    expect(Math.abs(rate(ending({})) - FUMBLE.tackle)).toBeLessThan(0.01)
    expect(Math.abs(rate(ending({ reader: 0 })) - FUMBLE.failed)).toBeLessThan(0.02)
    expect(Math.abs(rate({ ...lineUp(1), time: 9 }) - FUMBLE.sack)).toBeLessThan(0.02)
    expect(rate(ending({ runner: { ...one, x: 27 } }))).toBe(0)
    expect(rate(ending({ runner: { ...one, z: 80 }, defenders: [{ ...one, z: 80 }] }))).toBe(0)
  }, 20_000)
})

describe("a live play", () => {
  it("is a sack when nothing is done in time, and then only the result gets older", () => {
    const sacked = until(lineUp(7), 20)
    expect(sacked.result?.outcome).toEqual({ kind: "sack" })
    expect(sacked.time).toBeCloseTo(pocketOf(sacked), 1)
    const later = stepPlay(sacked, ahead, 1)
    expect([later.time, later.result?.age]).toEqual([sacked.time, 1])
  })
  it("waits for the ball to come down before the result", () => {
    // The first play where that throw is good
    const thrown = Array.from({ length: 20 }, (_, seed) => throwBall(until(lineUp(seed), 1.2), 0, false)).find((play) => until(play, play.pass!.flight.thrownAt + play.pass!.settled.at + 0.05).caught)!
    const { flight, settled } = thrown.pass!
    expect(until(thrown, flight.thrownAt + settled.at - 0.05).result).toBeNull()
    const { kind } = settled.result
    expect(kind).toBe("complete")
    expect(stepPlay(until(thrown, flight.thrownAt + settled.at - 0.01), ahead, 1 / 30).caught?.receiver).toBe(0)
    expect(until(thrown, 20).result?.outcome.kind).toBe(kind)
  })
  it("can't throw or run right after the snap, or do both", () => {
    const early = until(lineUp(1), SETTLE / 2)
    expect(canAct(early)).toBe(false)
    expect(scramble(early)).toBe(early)
    expect(throwBall(early, 0, false)).toBe(early)
    const running = scramble(until(early, 0.5))
    expect(throwBall(running, 0, false)).toBe(running)
    const thrown = throwBall(until(early, 0.5), 0, false)
    expect(scramble(thrown)).toBe(thrown)
    expect(dodge(thrown, "juke", 1)).toBe(thrown)
    expect(throwBall(thrown, 1, false)).toBe(thrown)
  })
  it("scores a run that reaches the goal line", () => {
    const running = scramble(until(lineUp(3, 0, 1), 0.5))
    const { result } = until({ ...running, carry: { ...running.carry!, runner: { x: 0, z: 0.9, vx: 0, vz: 7 } } }, 20)
    expect(result).toMatchObject({ outcome: { kind: "run", yards: 1 }, touchdown: true })
  })
})

describe("luck", () => {
  it("is different for every play of a run", () => {
    for (const seed of [0, 1, 812345]) expect(new Set(Array.from({ length: 41 }, (_, count) => luckOf(seed, count))).size).toBe(41)
  })
  it("is the same every time a run is replayed", () => {
    for (const seed of [2, 77, 812345]) for (const receiver of [0, 1, 2]) {
      expect(toss(lineUp(seed, 1), receiver, 1.3).result).toEqual(toss(lineUp(seed, 1), receiver, 1.3).result)
    }
  }, 30_000)
  it("differs between runs, even for the same throw against the same defense", () => {
    // Someone is on the receiver, so it could go either way.
    const play = Array.from({ length: 40 }, (_, seed) => until(lineUp(seed), 1.3)).find((play) => {
      const kinds = [0.01, 0.99].map((roll) => settlePass(play.plan, aimAt(play, 0, false), { random: () => roll }).result.kind)
      return kinds[0] !== kinds[1]
    })!
    const kinds = Array.from({ length: 60 }, (_, seed) => throwBall({ ...play, luck: luckOf(seed * 9973, 0) }, 0, false).pass!.settled.result.kind)
    expect(new Set(kinds).size).toBeGreaterThan(1)
  }, 30_000)
  it("leaves catches as likely as with truly random rolls", () => {
    const seeded: Record<string, number> = {}
    const random: Record<string, number> = {}
    const add = (counts: Record<string, number>, kind: string) => (counts[kind] = (counts[kind] ?? 0) + 1)
    let throws = 0
    let state = 1
    const roll = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
    PLAYS.forEach((_, n) => {
      const play = until(lineUp(n * 4999, n), 1.3)
      for (const receiver of [0, 1, 2]) {
        const flight = aimAt(play, receiver, false)
        for (let run = 0; run < 400; run++) {
          throws++
          add(seeded, throwBall({ ...play, luck: luckOf(run * 2503 + 11, n) }, receiver, false).pass!.settled.result.kind)
          add(random, settlePass(play.plan, flight, { random: roll }).result.kind)
        }
      }
    })
    for (const kind of ["complete", "incomplete", "intercepted"]) expect(Math.abs(seeded[kind] - random[kind]) / throws).toBeLessThan(0.01)
  }, 30_000)
})

describe("carrying the ball", () => {
  const start = (more = {}) => startCarry(SCRAMBLE, { runner: { x: 0, z: 5 }, defenders: [], rushers: [], blockers: [], notice: [], shed: [], speed: 6, ...more })
  it("keeps the speed someone already had", () => {
    const step = (vz: number) => stepCarry(start({ runner: { x: 0, z: 5, vx: 0, vz } }), ahead, [], 75, 1 / 60).runner
    expect(step(6).z).toBeGreaterThan(step(0).z)
    expect(step(6).vz).toBeGreaterThanOrEqual(6)
  })
  it("uses the runner's own speed", () => {
    const slow = startCarry({ ...SCRAMBLE, speed: 3 }, { ...start(), notice: [], shed: [] })
    const run = (carry: typeof slow) => { let now = carry; for (let i = 0; i < 60; i++) now = stepCarry(now, ahead, [], 75, 1 / 60); return now.runner.z }
    expect(run(slow)).toBeLessThan(run(start()) - 2)
  })
  it("lets blockers move, and still goes around them", () => {
    const next = stepCarry(start({ blockers: [{ x: 0, z: 5.9, vx: 0, vz: -30 }] }), { x: 0, z: 0 }, [], 75, 1 / 60)
    expect(next.blockers[0].z).toBeCloseTo(5.4)
    expect(Math.hypot(next.runner.x - next.blockers[0].x, next.runner.z - next.blockers[0].z)).toBeCloseTo(SCRAMBLE.body)
  })
})

describe("downs without a score", () => {
  it("says what each play means", () => {
    const at = { ballOn: 60, down: 4, toGo: 5 }
    expect([4, 5, 40].map((gained) => advance(at, gained).next)).toEqual(["turnover", "first", "touchdown"])
    expect(advance({ ...at, down: 1 }, -3)).toEqual({ downs: { ballOn: 57, down: 2, toGo: 8 }, next: "down" })
    expect(advance({ ...at, ballOn: 90 }, 5).downs).toEqual({ ballOn: 95, down: 1, toGo: 5 })
  })
})
