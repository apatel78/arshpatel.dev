import { describe, expect, it } from "vitest"
import { BREAKAWAY, SCRAMBLE } from "./config"
import { breakawayOf } from "./carry"
import { defendersAt } from "./coverage"
import { newRun } from "./drive"
import { replay } from "./leaderboard"
import { dodge, newPlay, scramble, SETTLE, stepPlay } from "./live-play"
import { settlePass } from "./pass"
import { callPlay, setUp } from "./playcall"
import { quickPlay, type Hands } from "./quick-play"
import { resultNote, statsOf } from "./result-text"
import { playersOnPass, receiverAt } from "./routes"
import type { SoundName } from "./sound"
import { throwTo } from "./throw"

const FRAME = 1 / 60

/** A whole game with nobody at the screen: hands that do what the test says, and everything that was heard. */
function table(spread = 0.68) {
  const screen = { spread, over: 0, heard: [] as SoundName[], steer: { x: 0, z: 0 }, kept: [] as (boolean | undefined)[], dropped: 0, forgot: 0, used: 0 }
  const hands: Hands = {
    steering: () => screen.steer,
    hold: () => null,
    drop: () => void screen.dropped++,
    resting: () => false,
    letGo: (steering) => void screen.kept.push(steering),
    takeOver: () => {},
    forgetKeys: () => void screen.forgot++,
    useKeys: () => void screen.used++,
    reset: () => {},
  }
  const game = quickPlay(hands, { spread: () => screen.spread, pace: () => 1, ahead: () => {}, ball: () => ({ x: 0, y: 2, z: -5 }) }, { changed: () => {}, over: () => void screen.over++, sound: (name) => void screen.heard.push(name), roar: () => {} })
  const wait = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) game.frame(FRAME)
  }
  /** Until this is true, or for 30 seconds. */
  const until = (done: () => boolean) => {
    for (let i = 0; i < 1800 && !done(); i++) game.frame(FRAME)
    return done()
  }
  /** Picks a play of this kind and snaps it. */
  const snap = (kind: "pass" | "run") => {
    until(() => game.now.phase === "huddle")
    wait(0.3)
    game.pick(Math.max(0, game.now.choices.findIndex((call) => call.kind === kind)))
    wait(0.3)
    game.snap()
  }
  return { game, screen, wait, until, snap }
}

describe("a game against the clock", () => {
  it("goes from picking a play to the next down, and ends once", () => {
    const { game, screen, until, snap } = table()
    expect(game.now.phase).toBe("title")
    game.kickOff("easy", 7)
    expect([game.now.phase, game.now.choices.length]).toEqual(["huddle", 3])
    for (let i = 0; i < 60 && game.now.phase !== "over"; i++) {
      snap("pass")
      expect(game.now.phase).toBe("live")
      expect(until(() => game.now.phase !== "live")).toBe(true)
      until(() => game.now.phase !== "result")
    }
    expect([game.now.phase, screen.over]).toEqual(["over", 1])
    // What the server would make of it, with the time it really took
    expect(replay(game.now.plays, game.now.clock)?.score).toBe(game.now.run.score)
  })

  it("ignores a second tap right after the plays come up, and a snap when nothing is lined up", () => {
    const { game, wait } = table()
    game.kickOff("easy", 7)
    game.pick(0)
    game.snap()
    expect(game.now.phase).toBe("huddle")
    wait(0.3)
    game.pick(1)
    expect([game.now.phase, game.now.call]).toEqual(["ready", game.now.choices[1]])
    game.snap()
    expect(game.now.phase).toBe("ready")
  })

  it("lets a play be changed once a down", () => {
    const { game, wait } = table()
    game.kickOff("easy", 7)
    for (const phase of ["huddle", "ready"]) {
      wait(0.3)
      game.pick(0)
      game.change()
      expect(game.now.phase).toBe(phase)
    }
  })

  it("lines up again when the screen changes shape, and not once the ball is snapped", () => {
    const { game, screen, wait } = table()
    game.kickOff("easy", 7)
    wait(0.3)
    game.pick(1)
    wait(0.3)
    screen.spread = 0.42
    expect(game.frame(FRAME).plan.receivers[0].spread).toBe(0.42)
    game.snap()
    screen.spread = 0.68
    expect(game.frame(FRAME).plan.receivers[0].spread).toBe(0.42)
  })

  it("starts over at the next kickoff, without what the defense learned", () => {
    const { game, until, snap } = table()
    game.kickOff("hard", 7)
    snap("run")
    until(() => game.now.phase === "huddle")
    expect(game.now.ground).toEqual([true])
    game.kickOff("hard", 8)
    expect([game.now.ground, game.now.legs, game.now.tape, game.now.plays, game.now.run]).toEqual([[], [], [], [], newRun()])
  })
})

describe("pressing something early", () => {
  const ready = () => {
    const all = table()
    all.game.kickOff("easy", 7)
    all.snap("pass")
    return all
  }
  it("throws as soon as it can", () => {
    const { game, screen, wait } = ready()
    game.throwTo(1, false)
    expect(game.now.play!.pass).toBeNull()
    wait(SETTLE + 0.05)
    expect(game.now.play!.pass!.flight.receiver).toBe(1)
    expect(screen.dropped).toBe(1)
  })
  it("scrambles instead when that came first, and keeps the finger that started it", () => {
    const { game, screen, wait } = ready()
    game.scramble()
    game.throwTo(1, false)
    wait(SETTLE + 0.05)
    expect([Boolean(game.now.play!.carry), game.now.play!.pass]).toEqual([true, null])
    expect(screen.kept).toEqual([true])
  })
  it("doesn't touch a ball that's already in the air", () => {
    const { game, screen, wait } = ready()
    wait(SETTLE + 0.1)
    game.throwTo(1, true)
    const { ball } = game.now
    const { forgot } = screen
    game.throwTo(0, true)
    expect(game.now.ball).toBe(ball)
    expect(screen.forgot).toBe(forgot)
    expect(game.now.play!.pass!.flight.receiver).toBe(1)
  })
  it("says so when the receiver is off the screen", () => {
    const { game, screen, wait } = ready()
    wait(SETTLE + 0.1)
    game.unseen(2)
    wait(0.05)
    expect([game.hud().tip, screen.heard.at(-1)]).toEqual(["Look for 3 first", "refused"])
    wait(1.1)
    expect(game.hud().tip).toBe("")
  })
  it("skips a result only once it has been seen", () => {
    const { game, until, wait } = ready()
    until(() => game.now.phase === "result")
    game.skip()
    wait(0.9)
    expect(game.now.phase).toBe("result")
    game.skip()
    wait(0.05)
    expect(game.now.phase).toBe("huddle")
  })
})

describe("jukes and spins around a catch", () => {
  /** A game with a pass caught on the run, pressing juke this long before the catch. */
  const caught = (press: (game: ReturnType<typeof table>["game"], left: number) => void) => {
    for (let seed = 1; seed < 60; seed++) {
      const all = table()
      all.game.kickOff("easy", seed)
      all.snap("pass")
      all.wait(1.6)
      all.game.throwTo(seed % 3, false)
      const { pass } = all.game.now.play!
      if (pass?.settled.result.kind !== "complete" || pass.settled.result.dive) continue
      const until = () => pass.flight.thrownAt + pass.settled.at - all.game.now.play!.time
      while (all.game.now.play!.pass && !all.game.now.play!.result) {
        press(all.game, until())
        all.game.frame(FRAME)
      }
      if (all.game.now.play!.caught) return all
    }
    throw new Error("nobody caught one")
  }
  const moved = ({ game, wait }: ReturnType<typeof caught>) => {
    for (let i = 0; i < 45 && !game.now.play!.result; i++) {
      wait(FRAME)
      if (game.now.play!.carry!.moves) return true
    }
    return false
  }
  it("waits for a move pressed just before the catch, or any time before the first one is ready", () => {
    expect(moved(caught(() => {}))).toBe(false)
    expect(moved(caught((game, left) => left < 0.1 && game.dodge("juke")))).toBe(true)
    const all = caught(() => {})
    all.game.dodge("spin")
    expect(all.game.now.play!.carry!.moves).toBe(0)
    expect(moved(all)).toBe(true)
  })
  it("forgets one pressed long before the catch", () => {
    let done = false
    expect(moved(caught((game, left) => {
      if (!done && left > 0.5) game.dodge("juke")
      done = true
    }))).toBe(false)
  })
  it("lets a key that's still held steer a moment into the run, once", () => {
    const { game, screen, wait } = caught(() => {})
    expect(screen.used).toBe(0)
    for (let i = 0; i < 40 && !game.now.play!.result; i++) wait(FRAME)
    expect(screen.used).toBe(1)
  })
})

describe("the final screen", () => {
  it("counts the passes, and finds the longest play", () => {
    const outcomes = [{ kind: "complete", yards: 12, after: 3 }, { kind: "incomplete" }, { kind: "intercepted" }, { kind: "sack" }, { kind: "run", yards: 31 }, { kind: "fumbled", yards: 60 }] as const
    expect(statsOf(outcomes.map((outcome) => ({ outcome })))).toEqual({ thrown: 3, caught: 1, picked: 1, longest: 31 })
    expect(statsOf([])).toEqual({ thrown: 0, caught: 0, picked: 0, longest: 0 })
  })
})

describe("the football", () => {
  it("never lets anyone behind a deep zone", () => {
    for (const call of ["cover3", "cover4"] as const) for (let seed = 0; seed < 12; seed++) {
      const { receivers, defense } = setUp(1, call, seed, { spread: 0.68 }) // two of them run deep
      for (const t of [1.4, 2, 2.6]) {
        const deepest = Math.max(...defendersAt(receivers, defense, t).map(({ z }) => z))
        for (const receiver of receivers) expect(receiverAt(receiver, t).z).toBeLessThan(deepest)
      }
    }
  })
  it("goes through the line when only forward is held, but not as well as steering", () => {
    const run = (steer: { x: number; z: number }) => {
      let yards = 0
      for (let seed = 0; seed < 60; seed++) {
        let play = newPlay({ plan: setUp(seed % 22, "man", seed, { spread: 0.68 }), goal: 60, breaker: seed % 4, spy: false, luck: seed })
        while (play.time < 1.2) play = stepPlay(play, { x: 0, z: 0 }, FRAME)
        play = scramble(play)
        while (!play.result) play = stepPlay(play, steer, FRAME)
        yards += "yards" in play.result.outcome ? play.result.outcome.yards : 0
      }
      return yards / 60
    }
    const forward = run({ x: 0, z: 1 })
    expect(forward).toBeGreaterThan(1.5)
    expect(forward).toBeLessThan(SCRAMBLE.good)
  })
  it("crowds the line the same way on a pass as on a run, and leaves more open", () => {
    const plans = (crowded: boolean) => Array.from({ length: 40 }, (_, i) => callPlay(i, i * 131 + 3, { spread: 0.68, mode: "hard", crowded }))
    const up = (crowded: boolean) => plans(crowded).reduce((sum, { receivers, defense }) => sum + defendersAt(receivers, defense, 0)[3].z, 0) / 40
    expect(up(true)).toBeLessThan(up(false) * 0.8)
    for (const { defense } of plans(true)) expect(defense.family).not.toBe("zone")
  })
  it("leans the safety toward a receiver the defense has learned", () => {
    const at = (watch: number[]) => {
      const { receivers, defense } = setUp(0, "cover3", 5, { spread: 0.68, watch })
      return defendersAt(receivers, defense, 0)[4].x
    }
    expect(at([2])).toBeGreaterThan(at([]) + 2)
    expect(at([0])).toBeLessThan(at([]) - 2)
  })
  it("speeds up once nobody is left to beat, never so much that the server turns the run down", () => {
    let play = newPlay({ plan: setUp(0, "man", 1, { spread: 0.68 }), goal: 75, breaker: 0, spy: false, luck: 1 })
    while (play.time < SETTLE) play = stepPlay(play, { x: 0, z: 0 }, FRAME)
    play = scramble(play)
    // Everybody falls down, which is as fast as a run can go.
    play = { ...play, carry: { ...play.carry!, defenders: [], rushers: [], blockers: [], notice: [], shed: [] } }
    let clock = play.time
    let fastest = 1
    while (!play.result) {
      const times = breakawayOf(play.carry!)
      fastest = Math.max(fastest, times)
      play = stepPlay(play, { x: 0, z: 1 }, FRAME * times)
      clock += FRAME
    }
    expect(play.result.touchdown).toBe(true)
    expect(fastest).toBeCloseTo(BREAKAWAY.times)
    expect(clock).toBeGreaterThan(0.5 + 75 / 10)
    expect(dodge(play, "juke", 1)).toBe(play)
  })
  it("only says someone stepped in front of a throw when they did", () => {
    let lanes = 0
    for (let seed = 0; seed < 200; seed++) {
      const plan = callPlay(seed % 22, seed, { spread: 0.68, mode: "hard" })
      const flight = throwTo(plan, seed % 3, 1.5 + (seed % 5) * 0.3, seed % 2 ? "bullet" : "lob", 0, 0)
      const { at, spoiled } = settlePass(plan, flight, { random: () => 0.1 })
      if (spoiled?.how !== "lane" || flight.time - at > 0.2) continue
      lanes++
      const { receivers, defenders } = playersOnPass(plan, flight, at)
      const [me, them] = [receivers[flight.receiver], defenders[spoiled.defender]]
      expect(Math.hypot(me.x - them.x, me.z - them.z)).toBeGreaterThan(1.5)
    }
    expect(lanes).toBeGreaterThan(0)
  })
  it("says who spoiled a throw", () => {
    const play = newPlay({ plan: setUp(0, "man", 1), goal: 75, breaker: 0, spy: false, luck: 1 })
    const spoiled = { ...play, pass: { flight: {} as never, settled: { result: { kind: "incomplete", why: "broken up" } as const, at: 1, spoiled: { defender: 3, how: "lane" } as const } }, result: { outcome: { kind: "incomplete", why: "broken up" } as const, receiver: -1, defender: -1, landing: null, touchdown: false, age: 0 } }
    expect(resultNote(newRun(), newRun(), spoiled, "hard")).toBe("Man. The linebacker stepped in front of it")
  })
})
