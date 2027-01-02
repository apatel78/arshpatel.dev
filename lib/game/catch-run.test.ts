import { describe, expect, it } from "vitest"
import { type Carry, fromBehind, type CarryStart, makeMove, startCarry, stepCarry } from "./carry"
import { CATCH_RUN, COVERAGE, FIELD, type Mode, SCORE, SCRAMBLE } from "./config"
import { applyPlay, newRun } from "./drive"
import { aimAt, dodge, type LivePlay, luckOf, newPlay, playersAt, pocketOf, stepPlay, throwBall } from "./live-play"
import { lookAt } from "./pass"
import { callPlay, playAt } from "./playcall"
import { dice } from "./rng"
import { rememberRun } from "./scout"
import { heading, keysToward, lookKeys } from "./steer"
import type { Point } from "./throw"

const FRAME = 1 / 60
const ahead = { x: 0, z: 1 }
const none = { x: 0, z: 0 }
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

/** A pass on its way that will be caught in the field of play, like an average player throws them. */
function throwFrom(seed: number, mode: Mode, spread = 0.68, goal = 75): LivePlay | null {
  const roll = dice(seed * 7717 + 5)
  let play = newPlay({ plan: callPlay(playAt(seed, 0), seed * 13, { spread, maxZ: goal + 9, mode }), goal, breaker: seed % 4, spy: false, luck: luckOf(seed, 0) })
  const at = 0.7 + roll() * (pocketOf(play) - 1)
  while (play.time < at) play = stepPlay(play, none, FRAME)
  const bullet = roll() < 0.4
  const open = [0, 1, 2].filter((i) => lookAt(play.plan, aimAt(play, i, bullet)) === "open")
  play = throwBall(play, open.length ? open[Math.floor(roll() * open.length)] : Math.floor(roll() * 3), bullet)
  return play.pass!.settled.result.kind === "complete" && play.pass!.flight.target.z < goal ? play : null
}
const throwsFor = (mode: Mode, seeds: number, spread?: number) => Array.from({ length: seeds }, (_, seed) => throwFrom(seed + 1, mode, spread)).filter((play) => play !== null)
const some = throwsFor("hard", 60)
const toCatch = (play: LivePlay) => {
  let now = play
  while (now.pass && !now.result) now = stepPlay(now, none, FRAME)
  return now
}
const caught = some.map(toCatch).filter(({ carry }) => carry)

const start = (more: Partial<CarryStart> = {}) => startCarry({ ...CATCH_RUN, chaseTired: undefined }, { runner: { x: 0, z: 5 }, defenders: [], rushers: [], blockers: [], notice: more.defenders?.map(() => 0) ?? [], shed: [], speed: COVERAGE.speed, ...more })
const go = (carry: Carry, steer: Point, { goal = 75, seconds = 20 } = {}) => {
  let now = carry
  for (let t = 0; t < seconds && !now.end; t += FRAME) now = stepCarry(now, steer, [], goal, FRAME)
  return now
}

describe("from the catch to the run", () => {
  it("moves nobody suddenly, from the throw to the tackle", () => {
    expect(caught.length).toBeGreaterThan(15)
    for (const from of some) {
      let play = from
      let last = playersAt(play, play.time)
      while (!play.result) {
        play = stepPlay(play, ahead, FRAME)
        if (play.result && !play.carry) break
        const now = playersAt(play, play.time)
        ;[...now.receivers, ...now.defenders].forEach((spot, i) => expect(gap(spot, [...last.receivers, ...last.defenders][i])).toBeLessThan(0.21)) // 12 yards a second
        last = now
      }
    }
  })
  it("keeps the speed everyone had", () => {
    let same = 0
    let all = 0
    for (const from of some) {
      let before = from
      let play = from
      while (play.pass && !play.result) [before, play] = [play, stepPlay(play, none, FRAME)]
      if (!play.carry) continue
      const [then, now] = [before.time - 0.05, before.time].map((time) => playersAt(before, time).defenders)
      play.carry.defenders.forEach(({ vx, vz }, i) => {
        all++
        if (gap({ x: (now[i].x - then[i].x) / 0.05, z: (now[i].z - then[i].z) / 0.05 }, { x: vx, z: vz }) < 1) same++
      })
    }
    expect(same / all).toBeGreaterThan(0.9) // the rest just got to the ball, or just saw it thrown
  })
  it("jogs upfield until the player steers, then goes that way at full speed", () => {
    const [play] = caught
    let alone = play
    let steered = play
    for (let i = 0; i < 24; i++) [alone, steered] = [stepPlay(alone, none, FRAME), stepPlay(steered, { x: -1, z: 0 }, FRAME)]
    expect(alone.carry!.runner.vz).toBeCloseTo(CATCH_RUN.speed * CATCH_RUN.jog, 1)
    expect(Math.hypot(steered.carry!.runner.vx, steered.carry!.runner.vz)).toBeCloseTo(CATCH_RUN.speed, 1)
    expect(steered.carry!.runner.vx).toBeLessThan(alone.carry!.runner.vx - 2)
    expect([alone.caught!.steered, steered.caught!.steered]).toEqual([false, true])
  })
  it("is still a catch, with the run added", () => {
    for (const play of caught) {
      let now = play
      while (!now.result) now = stepPlay(now, ahead, FRAME)
      const { outcome, receiver } = now.result
      expect(outcome.kind).toMatch(/complete|fumbled/)
      expect(outcome).toMatchObject({ yards: Math.min(74, Math.round(now.carry!.runner.z)) })
      expect(receiver).toBe(play.caught!.receiver)
      expect(rememberRun([], outcome)).toEqual([false])
    }
  })
})

describe("how a catch ends", () => {
  /** A pass that's about to be caught here, with the defenders somewhere else. */
  const landing = (goal: number, change: Partial<{ dive: boolean; z: number }> = {}) => {
    const play = some[0]
    const { flight } = play.pass!
    const target = { ...flight.target, z: change.z ?? flight.target.z }
    return toCatch({ ...play, goal, pass: { flight: { ...flight, target }, settled: { at: flight.time, result: { kind: "complete", receiver: flight.receiver, dive: change.dive ?? false } } } })
  }
  it("scores at once in the end zone, and ends with a dive", () => {
    const { target } = some[0].pass!.flight
    const score = landing(Math.floor(target.z))
    expect([score.carry, score.result?.touchdown, score.result?.outcome]).toEqual([null, true, { kind: "complete", yards: Math.floor(target.z) }])
    const dive = landing(75, { dive: true })
    expect([dive.carry, dive.result?.touchdown, dive.result?.outcome]).toEqual([null, false, { kind: "complete", yards: Math.round(target.z) }])
  })
  it("runs out of bounds, scores, or gets tackled", () => {
    expect(go(start({ runner: { x: 20, z: 5 } }), { x: 1, z: 0 }).end).toBe("out")
    expect(go(start({ runner: { x: -20, z: 5 } }), { x: -1, z: 0 }).end).toBe("out")
    expect(go(start(), ahead, { goal: 12 }).end).toBe("score")
    expect(go(start({ defenders: [{ x: 0, z: 15 }] }), ahead).end).toBe("tackled")
  })
  it("can't leave the back of our own end zone", () => {
    const back = go(start({ runner: { x: 0, z: 1 } }), { x: 0, z: -1 }, { goal: 97 }) // the ball is on our 3
    expect(back.end).toBe("out")
    expect(back.runner.z).toBeCloseTo(-3 - FIELD.endZone, 0)
  })
  it("keeps the passing streak, but pays the streak bonus only for the throw", () => {
    const before = { ...newRun(), streak: 2 }
    const all = applyPlay(before, { kind: "complete", yards: 14 })
    const ran = applyPlay(before, { kind: "complete", yards: 14, after: 6 })
    expect(ran).toMatchObject({ streak: 3, ballOn: all.ballOn, down: all.down })
    expect(ran.score).toBe(Math.round((8 * (1 + 2 * SCORE.streakBonus) + 6) * SCORE.perYard * 1.5))
    expect(applyPlay(before, { kind: "complete", yards: -2, after: 0 })).toMatchObject({ score: 0, streak: 3 })
  })
})

describe("who made the tackle", () => {
  it("says when it came from behind", () => {
    const from = (z: number, end: Carry["end"] = "tackled") => fromBehind({ ...start({ runner: { x: 0, z: 5 }, defenders: [{ x: 0.3, z }, { x: 9, z: 5 }] }), end })
    expect([from(4.3), from(5.6), from(4.3, "out")]).toEqual([true, false, false])
  })
})

describe("the chase", () => {
  it("runs to where the runner will be, not where they are", () => {
    const run = go(start({ runner: { x: -8, z: 5, vx: 0, vz: 5 }, defenders: [{ x: 8, z: 12 }] }), ahead, { seconds: 0.5 })
    const { vx, vz } = run.defenders[0]
    const straight = Math.atan2(5 - 12, -8 - 8)
    expect(Math.atan2(vz, vx)).not.toBeCloseTo(straight, 1)
    expect(vz).toBeGreaterThan(-2) // barely comes up at all
  })
  it("keeps the deepest defender deeper than the same one with help behind him", () => {
    const at = { x: 6, z: 18 }
    const z = (others: Point[]) => go(start({ defenders: [at, ...others] }), ahead, { seconds: 0.9 }).defenders[0].z
    expect(z([])).toBeGreaterThan(z([{ x: -20, z: 30 }]) + 0.3)
  })
  it("ignores moves for a moment after the catch, even when they're pressed", () => {
    const [play] = caught
    expect(dodge(play, "juke", 1).carry!.move).toBeNull()
    expect(play.carry!.recharge).toBeCloseTo(CATCH_RUN.secure, 1)
  })
})

describe("blocking", () => {
  it("holds the nearest defender ahead of the runner for a moment, then lets go for good", () => {
    let run = start({ defenders: [{ x: 0, z: 14 }, { x: 20, z: 30 }], blockers: [{ x: 0.5, z: 11, free: true }] })
    let held = 0
    for (let t = 0; t < 4 && !run.end; t += FRAME) {
      run = stepCarry(run, { x: 0, z: 0 }, [], 75, FRAME)
      if (run.blockers[0].left > 0) {
        held += FRAME
        expect(run.blockers[0].on).toBe(0)
      }
    }
    expect(held).toBeGreaterThan(0.8)
    expect(held).toBeLessThan(CATCH_RUN.block.lasts + 0.05)
    expect(run.blockers[0].done).toBe(true)
    expect(run.end).toBe("tackled") // he got past
  })
  it("never blocks from behind, or takes a defender the runner has passed", () => {
    const behind = go(start({ runner: { x: 0, z: 5 }, defenders: [{ x: 0, z: 10 }], blockers: [{ x: 0, z: 12, free: true }] }), none, { seconds: 0.4 })
    expect(behind.blockers[0].on).toBe(-1)
    const passed = go(start({ defenders: [{ x: 6, z: 2 }], blockers: [{ x: 4, z: 6, free: true }] }), ahead, { seconds: 0.3 })
    expect(passed.blockers[0].on).toBe(-1)
  })
  it("never has two on one defender, bodies on top of each other, or anyone stuck, on real catches", () => {
    for (const from of caught) for (const steer of [{ x: 0, z: 1 }, { x: 0.7, z: 0.7 }, { x: -0.7, z: 0.7 }, { x: 0.01, z: 0 }]) {
      let play = from
      const together: Record<string, number> = {}
      while (!play.result && play.carry!.elapsed < 8) {
        play = stepPlay(play, play.caught!.steered || steer.z ? steer : { x: 0, z: -1 }, FRAME)
        const { blockers, defenders, elapsed } = play.carry!
        const free = blockers.filter((blocker) => blocker.free)
        const on = free.filter(({ left }) => left > 0).map((blocker) => blocker.on)
        expect(new Set(on).size).toBe(on.length)
        free.forEach((blocker, b) => {
          expect(blocker.left).toBeLessThanOrEqual(CATCH_RUN.block.lasts)
          defenders.forEach((defender, d) => {
            if (elapsed > 0.5 && !defender.down) expect(gap(blocker, defender)).toBeGreaterThan(0.45)
            together[`${b} ${d}`] = gap(blocker, defender) < 0.8 ? (together[`${b} ${d}`] ?? 0) + FRAME : 0
            expect(together[`${b} ${d}`]).toBeLessThan(CATCH_RUN.block.lasts + 1.2)
          })
        })
      }
      expect(play.result).not.toBeNull() // the runner never gets away for good, or stands around forever
    }
  })
})

describe("steering after a catch", () => {
  const go = (...keys: string[]) => heading(keysToward(new Set(keys)))
  it("goes at full speed, a little upfield when it's only sideways, and back only when pulled back", () => {
    for (const steer of [{ x: 1, z: 0 }, { x: -0.4, z: 0.1 }, { x: 0.5, z: 0.5 }, { x: 0.2, z: -0.9 }, none]) {
      const { x, z } = heading(steer)
      expect(Math.hypot(x, z)).toBeCloseTo(1)
      expect(Math.sign(x)).toBe(Math.sign(steer.x))
    }
    for (const way of [go("a"), go("d"), go("ArrowLeft"), heading({ x: 2, z: -0.1 })]) {
      expect(way.z).toBeGreaterThan(0.25)
      expect(way.z).toBeLessThan(0.45)
    }
    expect(go("w").z).toBe(1)
    expect(go("s").z).toBe(-1)
    expect(heading({ x: 0.1, z: 0.1 })).toEqual(ahead) // too small a drag
  })
  it("ignores keys that were turning the head, but not up", () => {
    const held = new Set(["a", "s", "ArrowRight", "w"])
    const ignored = lookKeys(held)
    expect([...ignored].sort()).toEqual(["ArrowRight", "a", "s"])
    expect(keysToward(held, ignored)).toEqual(ahead)
    ignored.delete("a") // let go and pressed again
    expect(keysToward(held, ignored)).toEqual({ x: -1, z: 1 })
  })
})

describe("the first moment after a catch", () => {
  const crowd = [{ x: 0.4, z: 5.4 }, { x: -0.5, z: 5 }, { x: 0, z: 4.2 }]
  it("lets nobody tackle, and keeps them at arm's length", () => {
    let run = start({ defenders: crowd, rushers: [{ x: 0.3, z: 4.5 }], shed: [0] })
    while (run.elapsed < CATCH_RUN.grace.lasts - FRAME * 1.5) {
      run = stepCarry(run, ahead, [], 75, FRAME)
      expect(run.end).toBeNull()
      for (const body of [...run.defenders, ...run.rushers]) expect(gap(body, run.runner)).toBeGreaterThan(CATCH_RUN.grace.room - 0.01)
    }
    expect(go(run, ahead).end).toBe("tackled")
  })
  it("never ends a real catch with a tackle", () => {
    for (const spread of [0.68, 0.42]) for (const from of throwsFor("hard", 60, spread).map(toCatch).filter(({ carry }) => carry)) {
      let play = from
      while (!play.result) play = stepPlay(play, ahead, FRAME)
      if (play.carry!.end === "tackled") expect(play.carry!.elapsed).toBeGreaterThanOrEqual(CATCH_RUN.grace.lasts)
    }
  }, 30_000)
  it("ends with a shove, even when frames are uneven", () => {
    for (let seed = 1; seed < 60; seed++) {
      const roll = dice(seed)
      let run = start({ defenders: crowd })
      while (run.elapsed < CATCH_RUN.grace.lasts) run = stepCarry(run, ahead, [], 75, 0.008 + roll() * 0.03)
      expect(run.end).toBeNull()
      expect(run.defenders.some(({ dazed }) => dazed)).toBe(true)
    }
  })
  it("is only for catches", () => {
    expect(SCRAMBLE).not.toHaveProperty("grace")
    expect(go(startCarry(SCRAMBLE, { runner: { x: 0, z: 5 }, defenders: crowd, rushers: [], blockers: [], notice: [0, 0, 0], shed: [], speed: COVERAGE.speed }), ahead, { seconds: FRAME * 2 }).end).toBe("tackled")
  })
})

describe("jukes and spins", () => {
  const ready = (x: number) => start({ defenders: [{ x, z: 5 }] })
  it("take longer to come back, and cost speed, when there's nobody near", () => {
    const good = makeMove(ready(1.5), "juke", -1)
    const wasted = makeMove(ready(8), "juke", -1)
    const early = makeMove(ready(4), "juke", -1)
    expect([good.early, early.early, wasted.early]).toEqual([false, true, false])
    expect(early.recharge).toBeGreaterThan(good.recharge)
    expect(early.recharge).toBeLessThan(wasted.recharge)
    expect(good).toMatchObject({ recharge: CATCH_RUN.juke.recharge, slowed: 0 })
    expect(wasted.recharge).toBeGreaterThan(good.recharge)
    const speed = (run: Carry) => go({ ...run, defenders: [], notice: [] }, ahead, { seconds: 0.5 }).runner.vz
    expect(speed(wasted)).toBeLessThan(speed(good) - 1)
  })
  it("don't move further away when they're pressed too soon", () => {
    const run = start({ recharge: 0.5 })
    expect(makeMove(run, "spin", 0)).toEqual(run)
  })
  it("count a defender who looks within reach, but not one on the ground", () => {
    expect(makeMove(ready(2.8), "juke", -1).slowed).toBe(0)
    const run = ready(1.3)
    expect(makeMove({ ...run, defenders: [{ ...run.defenders[0], dazed: 0.3, down: true }] }, "juke", -1).slowed).toBeGreaterThan(0)
  })
  it("count someone chasing from a little further, because they look closer from behind", () => {
    const wastedAt = (z: number) => makeMove(start({ defenders: [{ x: 0, z: 5 + z }] }), "juke", -1).slowed > 0
    expect([wastedAt(-3.1), wastedAt(3.1), wastedAt(-3.3)]).toEqual([false, true, true])
  })
  it("knock over anyone right beside a spin", () => {
    const spun = stepCarry(makeMove({ ...start({ defenders: [{ x: 1.1, z: 5 }] }), elapsed: 1 }, "spin", -1), ahead, [], 75, FRAME)
    expect(spun.defenders[0].down).toBe(true)
  })
})

describe("a sharp turn", () => {
  /** Runs up, then cuts left with one defender here, coming in. */
  const cut = (defender: Point & { vx?: number; vz?: number }, more: Partial<Carry> = {}) => {
    const run = { ...start({ runner: { x: 0, z: 5, vx: 0, vz: 4.6 }, defenders: [defender] }), elapsed: 1, ...more }
    return go(run, { x: -1, z: 0.5 }, { seconds: 0.12 })
  }
  it("makes one defender ahead miss a step, and only now and then", () => {
    const front = { x: 0.5, z: 7.6, vx: 0, vz: -3 }
    const once = cut(front)
    expect(once.defenders[0].dazed).toBeGreaterThan(0)
    expect(once.cutIn).toBeGreaterThan(CATCH_RUN.cut.recharge - 0.2)
    expect(cut(front, { cutIn: 1 }).defenders[0].dazed).toBeUndefined()
  })
  it("earns a short burst of speed when it works, and nothing when it doesn't", () => {
    const front = { x: 0.5, z: 7.6, vx: 0, vz: -3 }
    const speed = (run: Carry) => { const { runner } = go({ ...run, defenders: [], notice: [] }, ahead, { seconds: 0.3 }); return Math.hypot(runner.vx, runner.vz) }
    expect(speed(cut(front))).toBeGreaterThan(speed(cut(front, { cutIn: 1 })) + 0.8)
    expect(go({ ...cut(front), defenders: [], notice: [] }, ahead, { seconds: 1 }).burst).toBe(0)
  })
  it("does nothing to anyone behind, and doesn't slow them", () => {
    const behind = { x: 0.3, z: 2.5, vx: 0, vz: 5 }
    expect(cut(behind).defenders[0].dazed).toBeUndefined()
    expect(cut(behind).cutIn).toBe(0)
    const chaser = (slip: number) => {
      const run = start({ runner: { x: 0, z: 9, vx: 0, vz: 4.6 }, defenders: [{ x: 0, z: 2, vx: 0, vz: 6 }] })
      return go({ ...run, elapsed: 1, style: { ...run.style, pursuit: { ...run.style.pursuit!, slip } } }, { x: -1, z: 0.5 }, { seconds: 0.4 }).defenders[0]
    }
    expect(chaser(0.9)).toEqual(chaser(0))
  })
})

type Moves = "none" | "timed" | "juke" | "spin" | number // or a press every so many frames
type Way = "none" | "straight" | "away" | "cuts"
const LATE = 15 // frames, or 250 milliseconds, that players see things behind
const HANDS = 9 // frames between decisions
const SIDEWAYS = 0.35 // seconds each way for someone weaving on purpose

/** Where an average player steers: away from everyone ahead, in proportion to how close they are. */
function away({ runner, defenders }: Carry): Point {
  let x = 0
  for (const body of defenders) {
    const far = gap(body, runner)
    if (!body.dazed && far < 10 && body.z > runner.z - 2) x += ((runner.x - body.x) / far ** 2) * (1 - far / 10) * 3.3
  }
  return { x: Math.abs(runner.x) > 23.6 && x * runner.x > 0 ? -Math.sign(runner.x) * 0.2 : x, z: 1 }
}

/** An average player, who sees everything late. Moves are made when someone is close, or at a steady rate. */
function play(from: LivePlay, way: Way, moves: Moves, seed: number) {
  const seen: Carry[] = []
  let now = from
  let steer = none
  for (let frame = 0; !now.result; frame++) {
    seen.push(now.carry!)
    const { elapsed, recharge } = now.carry!
    const late = seen[Math.max(0, frame - LATE)]
    if (frame >= LATE && frame % HANDS === 0 && way !== "none") steer = way === "away" ? away(late) : ahead
    if (way === "cuts") steer = { x: Math.floor(elapsed / SIDEWAYS) % 2 ? 1 : -1, z: 0.5 }
    const beat = frame + seed * 7
    const near = frame >= LATE && late.defenders.some((body) => !body.dazed && gap(body, late.runner) < 2.1)
    const kind = moves === "juke" || moves === "spin" ? moves : Math.floor(typeof moves === "number" ? beat / moves : beat) % 2 ? "juke" : "spin"
    if (typeof moves === "number" ? beat % moves === 0 : moves !== "none" && near && recharge <= 0) now = dodge(now, kind, steer.x)
    now = stepPlay(now, steer, FRAME)
  }
  return { yards: now.carry!.runner.z - from.carry!.runner.z, touchdown: now.result.touchdown }
}
const mean = (yards: number[]) => yards.reduce((sum, y) => sum + y, 0) / yards.length

describe.each([["a laptop", 0.68], ["an upright phone", 0.42]])("yards after the catch on %s", (_, spread) => {
  const catches = (mode: Mode) => throwsFor(mode, 360, spread).map(toCatch).filter(({ carry }) => carry)
  const hard = catches("hard")
  const run = (from: LivePlay[], way: Way, moves: Moves) => from.map((one, i) => play(one, way, moves, i))
  const yards = (way: Way, moves: Moves) => mean(run(hard, way, moves).map((one) => one.yards))
  const timed = run(hard, "away", "timed").map((one) => one.yards)

  it("are about right for an average player", () => {
    expect(hard.length).toBeGreaterThan(80)
    expect(mean(timed)).toBeGreaterThan(5)
    expect(mean(timed)).toBeLessThan(8)
    expect(timed.filter((y) => y > 15).length / timed.length).toBeLessThan(0.15)
  }, 60_000)
  it("reward running, and moves at the right moment", () => {
    const [still, straight] = [yards("none", "none"), yards("straight", "none")]
    expect(straight).toBeGreaterThan(still * 1.2)
    expect(mean(timed)).toBeGreaterThan(straight)
    const [juke, spin] = [yards("away", "juke"), yards("away", "spin")]
    expect(Math.min(juke, spin) / Math.max(juke, spin)).toBeGreaterThan(0.75) // about as good as each other
    expect(Math.max(juke, spin)).toBeLessThan(10)
  }, 60_000)
  it("are fewer when mashing, hardly more with a steady press, and never the whole field", () => {
    for (const rate of [5, 9, 15, 30]) for (const way of ["away", "cuts"] as const) {
      const all = run(hard, way, rate)
      expect(mean(all.map((one) => one.yards))).toBeLessThan(mean(timed) * (rate < 9 ? 1 : 1.15))
      expect(all.filter((one) => one.touchdown && one.yards > 40).length / all.length).toBeLessThan(0.01)
    }
  }, 60_000)
  it("are a little more on easy", () => {
    const easy = mean(run(catches("easy"), "away", "timed").map((one) => one.yards))
    expect(easy).toBeGreaterThan(mean(timed) * 0.95)
    expect(easy).toBeLessThan(10.5) // deep catches are more often on the run, with everyone behind
  }, 60_000)
})

describe("pressing moves all the time", () => {
  it("still makes one in every run that lasts, at any speed", () => {
    for (const rate of [5, 9, 15]) for (const from of caught) {
      let now = from
      let made = 0
      for (let frame = 0; !now.result; frame++) {
        const before = now.carry!.move
        if (frame % rate === 0) now = dodge(now, "juke", 1)
        if (now.carry!.move && !before) made++
        now = stepPlay(now, ahead, FRAME)
      }
      if (now.carry!.elapsed > CATCH_RUN.secure + 0.3) expect(made).toBeGreaterThan(0)
    }
  })
})
