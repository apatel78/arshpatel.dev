import { describe, expect, it } from "vitest"
import { DRIVE, MODES, PASSES, SCORE, SCRAMBLE, THROW, VIEW } from "./config"
import { type Downs, downName, yardLine } from "./downs"
import { applyPlay, newRun, tick } from "./drive"
import { ballInFlight, makeView, placeBubbles } from "./field-art"
import { inTheLane, lookAt, readPass, resolvePass, settlePass } from "./pass"
import { CALLS, type CallName, defendersAt } from "./coverage"
import { callPlay, familyFor, openness, playAt, setUp } from "./playcall"
import { pocketAt, pocketSeconds } from "./pocket"
import { startScramble } from "./scramble"
import { makeMove, stepCarry, yardsRun } from "./carry"
import { remember, type Caught, watched } from "./scout"
import { pushRows, SPRITE, stepsAt, stride } from "./sprites"
import { type Flight, PLAYS, playersOnPass, receiverAt } from "./routes"
import { ballAt, hurryAt, throwTo, type Touch } from "./throw"

const situation = (at: Downs) => `${downName(at)} at ${yardLine(at.ballOn)}`

const TOUCHES: Touch[] = ["bullet", "lob"]
const NAMES = Object.keys(CALLS) as CallName[]
const lineUp = (play: number, spread = 1, call: CallName = "man", seed = play) => setUp(play, call, seed, { spread })
const always = (value: number) => () => value

describe("throwing", () => {
  it("leads the receiver, so the ball and the receiver arrive together", () => {
    for (let play = 0; play < PLAYS.length; play++) {
      const plan = lineUp(play)
      for (const touch of TOUCHES) {
        plan.receivers.forEach((receiver, i) => {
          const flight = throwTo(plan, i, 1.2, touch)
          if (flight.short) return
          const there = playersOnPass(plan, flight, flight.time).receivers[i]
          expect(Math.hypot(flight.target.x - there.x, flight.target.z - there.z)).toBeLessThan(0.1)
          // Only a deep lob is out in front of the route
          const route = receiverAt(receiver, 1.2 + flight.time)
          expect(Math.hypot(flight.target.x - route.x, flight.target.z - route.z)).toBeLessThan(touch === "lob" ? THROW.lead.yards + 0.1 : 0.1)
          const end = ballAt(flight, flight.time)
          expect(end.x).toBeCloseTo(flight.target.x)
          expect(end.z).toBeCloseTo(flight.target.z)
          expect(end.y).toBeCloseTo(THROW.catchHeight)
        })
      }
    }
  })
  it("throws a bullet flatter and faster than a lob", () => {
    const plan = lineUp(0)
    const [bullet, lob] = TOUCHES.map((touch) => throwTo(plan, 0, 1.2, touch))
    const peak = (flight: Flight) => Math.max(...Array.from({ length: 50 }, (_, i) => ballAt(flight, (flight.time * i) / 49).y))
    expect(bullet.time).toBeLessThan(lob.time * 0.75)
    expect(peak(lob)).toBeGreaterThan(peak(bullet) + 1)
  })
  it("drops a deep lob out in front of a receiver running downfield, and only that", () => {
    const go = lineUp(1) // Go deep
    const ends = (receiver: number, at: number, touch: "lob" | "bullet") => {
      const flight = throwTo(go, receiver, at, touch)
      return { flight, end: receiverAt(go.receivers[receiver], at + flight.time) }
    }
    const deep = ends(0, 2.4, "lob")
    expect(deep.flight.target.z - deep.end.z).toBeGreaterThan(1)
    // and the receiver gets there in time to catch it on the run
    expect(playersOnPass(go, deep.flight, deep.flight.time).receivers[0].z).toBeCloseTo(deep.flight.target.z, 1)
    for (const { flight, end } of [ends(0, 1.4, "bullet"), ends(0, 0.4, "lob"), ends(1, 2.4, "lob")]) expect(Math.abs(flight.target.z - end.z)).toBeLessThan(0.3)
  })
  it("doesn't cut a throw short while there's still time for a deep route", () => {
    expect([0.75, 0.85, 0.9].map(hurryAt)).toEqual([0, 0, 0])
    expect(hurryAt(1)).toBe(1)
  })
  it("comes up short when it's too far for a bullet, or thrown under pressure", () => {
    const plan = lineUp(1) // two go routes
    expect(throwTo(plan, 0, 3.4, "bullet").short).toBeGreaterThan(0)
    expect(throwTo(plan, 0, 3.4, "bullet").target.z + 5).toBeLessThanOrEqual(PASSES.bullet.reach)
    expect(throwTo(plan, 0, 3.4, "lob").short).toBe(0)
    expect(throwTo(plan, 0, 1.2, "lob", 1).short).toBe(1)
  })
  it("draws the ball leaving the hands and landing at the target, without a jump", () => {
    const flight = throwTo(lineUp(1), 0, 2, "lob")
    const hands = { x: 0.3, y: 0.6, z: -2 }
    const start = ballInFlight(flight, 0, hands)
    const end = ballInFlight(flight, flight.time, hands)
    expect([start.x, start.y, start.z].map((n) => Math.round(n * 1000) / 1000)).toEqual([0.3, 0.6, -2])
    expect(end.z).toBeCloseTo(flight.target.z)
    let last = start
    for (let t = 1 / 60; t < flight.time; t += 1 / 60) {
      const at = ballInFlight(flight, t, hands)
      expect(at.z).toBeGreaterThan(last.z)
      expect(Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z)).toBeLessThan(0.6)
      last = at
    }
  })
})

describe("routes", () => {
  it("starts every receiver on the line and keeps them in bounds", () => {
    for (let play = 0; play < PLAYS.length; play++) {
      for (const receiver of lineUp(play).receivers) {
        expect(receiverAt(receiver, 0)).toEqual(receiver.start)
        for (let t = 0; t < 6; t += 0.25) expect(Math.abs(receiverAt(receiver, t).x)).toBeLessThanOrEqual(29)
      }
    }
  })
  it("holds a pressed receiver up at the line", () => {
    const [receiver] = lineUp(1).receivers
    expect(receiverAt({ ...receiver, jam: 0.35 }, 2).z).toBeCloseTo(receiverAt({ ...receiver, jam: 0 }, 2).z - 0.35 * 6)
  })
})

describe("passes", () => {
  const target = { x: 0, z: 15 }
  const far = { x: 20, z: 40 }

  it("completes to an open receiver, on their feet", () => {
    expect(resolvePass(target, [far, target], [far], { random: always(0.5) })).toEqual({ kind: "complete", receiver: 1, dive: false })
  })
  it("falls incomplete with nobody near, or out of bounds", () => {
    expect(resolvePass(target, [far], [far], { random: always(0) }).kind).toBe("incomplete")
    expect(resolvePass({ x: 30, z: 10 }, [{ x: 30, z: 10 }], [far], { random: always(0) }).kind).toBe("incomplete")
  })
  it("can be intercepted when only the defender is there", () => {
    expect(resolvePass(target, [far], [target], { random: always(0.1) })).toEqual({ kind: "intercepted", defender: 0 })
  })
  it("always completes a throw to an open receiver", () => {
    expect(readPass(target, [target], [far]).look).toBe("open")
    expect(resolvePass(target, [target], [far], { random: always(0.999) }).kind).toBe("complete")
  })
  it("always completes a pass to a receiver who looks open", () => {
    let open = 0
    for (let play = 0; play < 36; play++) {
      const plan = lineUp(play, 0.7)
      for (const touch of TOUCHES) {
        for (let i = 0; i < 3; i++) {
          const flight = throwTo(plan, i, 1.6, touch)
          if (lookAt(plan, flight) !== "open") continue
          open++
          expect(settlePass(plan, flight, { random: always(0.999) }).result).toMatchObject({ kind: "complete", receiver: i })
        }
      }
    }
    expect(open).toBeGreaterThan(20)
  })
  it("lets a defender in the way get to a bullet, but not a lob", () => {
    // Look for a bullet that passes the linebacker, then throw the lob to the same receiver.
    let checked = 0
    for (let play = 0; play < 60; play++) {
      const plan = lineUp(play, 0.5, NAMES[play % 5])
      for (let t = 0.6; t < 3; t += 0.1) {
        for (let i = 0; i < 3; i++) {
          const bullet = throwTo(plan, i, t, "bullet")
          const lane = inTheLane(plan, bullet, MODES.hard.arms)
          if (!lane || bullet.target.z < 14) continue
          const settled = settlePass(plan, bullet, { random: always(0) })
          expect(settled).toMatchObject({ at: lane.at, result: { kind: "intercepted" } })
          expect(lane.at).toBeLessThan(bullet.time)
          if (!inTheLane(plan, throwTo(plan, i, t, "lob"))) checked++
        }
      }
    }
    expect(checked).toBeGreaterThan(3)
  })
  it("stops a pass when a defender is between the ball and the receiver, even right in front of them", () => {
    let near = 0
    for (let play = 0; play < 30; play++) {
      const plan = lineUp(play, 0.6, NAMES[play % 5])
      for (const touch of TOUCHES) {
        for (let t = 0.6; t < 3.2; t += 0.1) {
          for (let i = 0; i < 3; i++) {
            const flight = throwTo(plan, i, t, touch)
            // Someone a yard or two up the ball's path as it arrives
            const { x, z } = flight.target
            const length = Math.hypot(x, z + 5)
            const { defenders } = playersOnPass(plan, flight, flight.time - 0.06)
            const between = defenders.some((d) => {
              const along = ((x - d.x) * x + (z - d.z) * (z + 5)) / length
              const off = Math.abs((x - d.x) * (z + 5) - (z - d.z) * x) / length
              return along > 0.5 && along < 1.6 && off < 0.6
            })
            if (!between) continue
            near++
            expect(lookAt(plan, flight)).not.toBe("open")
            expect(settlePass(plan, flight, { random: always(0.5) }).result.kind).toBe("incomplete")
          }
        }
      }
    }
    expect(near).toBeGreaterThan(20)
  })
  it("punishes an underthrown ball", () => {
    const plan = lineUp(1)
    const flight = throwTo(plan, 0, 1.6, "lob", 1)
    expect(flight.short).toBe(1)
    expect(lookAt(plan, flight)).not.toBe("open")
    expect(settlePass(plan, flight, { random: always(0.99) }).result).toMatchObject({ kind: "incomplete", why: "underthrown" })
  })
  it("makes a covered catch harder than an open one", () => {
    expect(resolvePass(target, [target], [far], { random: always(0.7) }).kind).toBe("complete")
    expect(resolvePass(target, [target], [target], { random: always(0.7) }).kind).toBe("incomplete")
  })
})

describe("the drive", () => {
  it("moves the chains", () => {
    const run = applyPlay(newRun(), { kind: "complete", yards: 12 })
    expect(run).toMatchObject({ ballOn: 37, down: 1, toGo: 10, score: 90, streak: 1, secondsLeft: DRIVE.runSeconds - 2 })
  })
  it("pays more for a first down and for a long pass, and for a streak", () => {
    const short = applyPlay(applyPlay(newRun(), { kind: "complete", yards: 8 }), { kind: "complete", yards: 8 })
    expect(short.score).toBe(40 + 55) // the second is a first down on a streak
    expect(applyPlay(newRun(), { kind: "complete", yards: 16 }).score).toBe(120)
    const worth = (yards: number, toGo = 10) => applyPlay({ ...newRun(), toGo }, { kind: "run", yards }).score / (yards * SCORE.perYard)
    expect([4, 9, 10, 24, 25, 49, 50, 74].map((yards) => worth(yards))).toEqual([1, 1, 1.5, 1.5, 2, 2, 3, 3])
    expect([worth(4, 4), worth(12, 15)]).toEqual([1.25, 1.5])
  })
  it("counts downs, then starts again at the 30 with 15 seconds gone", () => {
    let run = newRun()
    for (let i = 0; i < 3; i++) run = applyPlay(run, { kind: "incomplete" })
    expect(run).toMatchObject({ down: 4, over: false })
    expect(applyPlay(run, { kind: "incomplete" })).toMatchObject({ ballOn: 30, down: 1, toGo: 10, streak: 0, secondsLeft: run.secondsLeft - 15, over: false })
  })
  it("scores a touchdown, and resets the ball", () => {
    const run = applyPlay(newRun(), { kind: "complete", yards: 90 })
    expect(run).toMatchObject({ ballOn: 25, down: 1, touchdowns: 1, score: 375 * 3 + 1000 })
  })
  it("loses yards on a sack but never past the goal line", () => {
    expect(applyPlay(newRun(), { kind: "sack" })).toMatchObject({ ballOn: 19, down: 2, toGo: 16, secondsLeft: DRIVE.runSeconds - 5 })
    expect(applyPlay({ ...newRun(), ballOn: 3 }, { kind: "sack" }).ballOn).toBe(1)
  })
  it("ends after the last play when time is up", () => {
    const late = tick(newRun(), DRIVE.runSeconds + 1)
    expect(late.over).toBe(false)
    expect(applyPlay(late, { kind: "incomplete" }).over).toBe(true)
  })
  it("takes time and field position for an interception, but plays on", () => {
    const run = applyPlay({ ...newRun(), ballOn: 70, down: 3, score: 900, streak: 4 }, { kind: "intercepted" })
    expect(run).toMatchObject({ ballOn: 30, down: 1, score: 800, streak: 0, secondsLeft: DRIVE.runSeconds - 15, over: false })
    const rich = { ...newRun(), score: 900 }
    expect(applyPlay(rich, { kind: "sack" }).score).toBe(875)
    expect(applyPlay({ ...rich, down: 4 }, { kind: "incomplete" }).score).toBe(825)
    expect(applyPlay({ ...rich, down: 4 }, { kind: "sack" }).score).toBe(825) // only the bigger one
    expect(applyPlay({ ...rich, score: 60 }, { kind: "intercepted" }).score).toBe(-40) // it can go below zero
    expect(applyPlay(rich, { kind: "incomplete" }).score).toBe(900)
    expect(applyPlay({ ...newRun(), secondsLeft: 10 }, { kind: "intercepted" }).over).toBe(true)
  })
  it("describes the situation", () => {
    expect(situation(newRun())).toBe("1st & 10 at OWN 25")
    expect(situation({ ...newRun(), ballOn: 94, down: 3, toGo: 6 })).toBe("3rd & goal at OPP 6")
  })
})

describe("coverage", () => {
  it("never moves a defender faster than they can run, before or after the throw", () => {
    NAMES.forEach((call, n) => {
      const plan = setUp(n, call, n, { spread: 0.6 })
      let last = defendersAt(plan.receivers, plan.defense, 0)
      const check = (now: typeof last) => {
        now.forEach((at, i) => expect(Math.hypot(at.x - last[i].x, at.z - last[i].z) / 0.02).toBeLessThan(8.1))
        last = now
      }
      for (let t = 0.02; t <= 1.4; t += 0.02) check(defendersAt(plan.receivers, plan.defense, t))
      const flight = throwTo(plan, 0, 1.4, "lob")
      last = playersOnPass(plan, flight, 0).defenders
      for (let t = 0.02; t <= flight.time; t += 0.02) check(playersOnPass(plan, flight, t).defenders)
    })
  })
  it("stays with a receiver who runs straight, and loses a step on a cut", () => {
    const gapTo = (receiver: number, play: number, t: number) => {
      const gaps = [1, 2, 3, 4, 5, 6].map((seed) => {
        const plan = setUp(play, "man", seed, { spread: 0.7 })
        const at = receiverAt(plan.receivers[receiver], t)
        const cover = defendersAt(plan.receivers, plan.defense, t)[receiver]
        return Math.hypot(at.x - cover.x, at.z - cover.z)
      })
      return gaps.reduce((a, b) => a + b) / gaps.length
    }
    expect(gapTo(0, 1, 2.5)).toBeLessThan(1.6) // a go route
    expect(gapTo(2, 2, 2.6)).toBeGreaterThan(gapTo(0, 1, 2.5)) // a curl, just after turning back
  })
  it("leaves short passes to the deep zones, and guards the deep middle with one deep", () => {
    const deepest = (call: CallName) => {
      const plan = setUp(1, call, 3, { spread: 0.7 })
      return Math.max(...defendersAt(plan.receivers, plan.defense, 2.5).map(({ z }) => z))
    }
    for (const call of NAMES) if (call !== "manHelp") expect(deepest(call)).toBeGreaterThan(14)
  })
  it("sends a rusher on a blitz, and gives less time", () => {
    const plan = setUp(0, "blitz", 1)
    expect(defendersAt(plan.receivers, plan.defense, 2)[3].z).toBeLessThan(0)
    expect(pocketSeconds(true)).toBeLessThan(pocketSeconds())
  })
  it("always leaves someone to find, but doesn't let every receiver win", () => {
    for (const { spread } of [VIEW.tall, VIEW.wide]) {
      for (const mode of ["easy", "hard"] as const) {
        let allOpen = 0
        for (let n = 0; n < 24; n++) {
          const plan = callPlay(n, n * 7, { spread, maxZ: 84, mode })
          const { moments, share, winners } = openness(plan)
          expect(moments).toBeGreaterThanOrEqual(3)
          expect(share).toBeLessThan(mode === "hard" ? 0.65 : 0.75)
          if (winners === 3) allOpen++
        }
        expect(allOpen).toBeLessThan(mode === "hard" ? 3 : 12)
      }
    }
  }, 30_000)
  it("covers worse in easy mode than in hard, on the same play", () => {
    const share = (mode: "easy" | "hard") => {
      let total = 0
      for (let n = 0; n < 60; n++) total += openness(setUp(n, NAMES[n % NAMES.length], n, { spread: 0.6, mode })).share
      return total / 60
    }
    expect(share("easy")).toBeGreaterThan(share("hard") * 1.15)
    expect(setUp(0, "blitz", 1).defense.mode).toBe("hard")
  })
  it("calls the same play for the same seed, and every kind of defense comes up", () => {
    const calls = Array.from({ length: 120 }, (_, n) => callPlay(n, n, { spread: 0.6 }).defense)
    expect(callPlay(3, 3, { spread: 0.6 }).defense.name).toBe(calls[3].name)
    expect(new Set(calls.map(({ name }) => name)).size).toBe(7)
    calls.forEach(({ family }, n) => expect(family).toBe(familyFor(n, n)))
  }, 30_000)
  it("is man and zone as often as each other, and a blitz one time in five", () => {
    const count = { man: 0, zone: 0, blitz: 0 }
    for (let seed = 0; seed < 300; seed++) for (let i = 0; i < 20; i++) count[familyFor(playAt(seed * 3331, i), seed * 3331 + i)]++
    expect(count.man / 6000).toBeCloseTo(0.4, 1)
    expect(Math.abs(count.man - count.zone) / 6000).toBeLessThan(0.03)
    expect(Math.abs(count.blitz / 6000 - 0.2)).toBeLessThan(0.02)
  })
  it.each([["cover2", 2], ["cover3", 3], ["cover4", 4], ["tampa2", 3], ["cover6", 3]] as const)("%s keeps %i deep, on either side", (call, deep) => {
    for (const play of [0, 6]) {
      const { receivers, defense } = setUp(play, call, 1, { spread: 0.68 }) // the slot receiver is on the left, then the right
      expect(defense.jobs.filter((job) => job.kind === "zone" && job.deep)).toHaveLength(deep)
      expect(defense.press).toEqual([false, false, false])
      // The slot corner covers the slot receiver's side in every zone.
      const slot = defense.jobs[1]
      if (slot.kind === "zone") expect(Math.sign(slot.at.x)).toBe(Math.sign(receivers[1].start.x))
      // Nobody has to cross the field, and nobody moves faster than they can run.
      const spots = Array.from({ length: 30 }, (_, i) => defendersAt(receivers, defense, i / 10))
      expect(Math.sign(spots[29][0].x)).toBe(-1)
      expect(Math.sign(spots[29][2].x)).toBe(1)
      for (let i = 1; i < spots.length; i++) spots[i].forEach((at, n) => expect(Math.hypot(at.x - spots[i - 1][n].x, at.z - spots[i - 1][n].z)).toBeLessThan(0.7))
    }
  })
})

describe("receiver numbers", () => {
  const view = makeView(427, 219)
  const receivers = [{ x: -30, z: 5 }, { x: 0, z: 12 }, { x: 30, z: 5 }]
  const shown = (yaw: number) => placeBubbles({ ...view, yaw }, receivers, 0).map(({ receiver }) => receiver)
  it("show only for receivers on the screen, and follow where you look", () => {
    expect(shown(0)).toEqual([1])
    expect(shown(-0.9)).toContain(0)
    expect(shown(-0.9)).not.toContain(2)
    expect(shown(0.9)).toContain(2)
  })
  it("don't cover each other or leave the screen", () => {
    const bubbles = placeBubbles(view, [{ x: 10, z: 10 }, { x: 10.2, z: 12 }, { x: 10.4, z: 14 }], 0)
    expect(bubbles).toHaveLength(3)
    bubbles.forEach(({ x }, i) => {
      expect(x).toBeLessThan(view.width - 9)
      if (i) expect(x - bubbles[i - 1].x).toBeGreaterThanOrEqual(20)
    })
  })
})

describe("a defense that learns", () => {
  const caught = (...throws: [play: number, receiver: number][]) =>
    throws.reduce<Caught[]>((tape, [play, receiver]) => remember(tape, play, receiver), [])
  it("lets a throw work twice, then takes it away", () => {
    expect(watched(caught([0, 2]), 0)).toEqual([])
    expect(watched(caught([0, 2], [0, 2]), 0)).toEqual([2])
    expect(watched(caught([0, 2], [0, 2]), 4)).toEqual([])
  })
  it("notices always throwing to the same receiver, even on different plays", () => {
    expect(watched(caught([0, 1], [1, 1], [2, 1], [3, 1]), 5)).toEqual([1])
  })
  it("forgets, and only takes away one at a time", () => {
    const old = caught([0, 2], [0, 2], ...Array.from({ length: 40 }, (_, i): [number, number] => [1 + (i % 5), i % 3]))
    expect(watched(old, 0)).not.toContain(2)
    expect(watched(caught([0, 0], [0, 0], [0, 1], [0, 1], [0, 2], [0, 2]), 0)).toHaveLength(1)
  })
  it("covers a watched receiver far better, and still leaves someone open", () => {
    let before = 0
    let after = 0
    for (let n = 0; n < 18; n++) {
      const receiver = n % 3
      before += openness(callPlay(n, n, { spread: 0.68 })).wins[receiver]
      const plan = openness(callPlay(n, n, { spread: 0.68, watch: [receiver] }))
      after += plan.wins[receiver]
      expect(plan.moments).toBeGreaterThanOrEqual(2)
    }
    expect(after).toBeLessThan(before * 0.35)
  }, 30_000)
  it("runs every play once before repeating, in a different order each run", () => {
    const run = (seed: number) => PLAYS.map((_, i) => playAt(seed, i))
    expect([...run(1)].sort((a, b) => a - b)).toEqual(PLAYS.map((_, i) => i))
    expect(new Set([1, 2, 3, 4, 5].map((seed) => run(seed).join())).size).toBeGreaterThan(2)
  })
})

describe("the playbook", () => {
  it("nearly always has someone who looks open for half a second on hard", () => {
    for (const { spread } of [VIEW.tall, VIEW.wide]) {
      const hidden = PLAYS.filter((_, i) => openness(callPlay(i, i * 7 + 3, { spread })).clear < 0.45)
      expect(hidden.length).toBeLessThanOrEqual(4)
    }
  }, 30_000)
  it("has 22 different plays with at least 12 kinds of route", () => {
    expect(new Set(PLAYS.map(({ slot, routes }) => [slot, ...routes].join())).size).toBe(22)
    expect(new Set(PLAYS.map(({ name }) => name)).size).toBe(22)
    expect(new Set(PLAYS.flatMap(({ routes }) => routes)).size).toBeGreaterThanOrEqual(12)
  })
  it("keeps every route inside the field, and puts the slot on the side it says", () => {
    PLAYS.forEach(({ slot }, i) => {
      const { receivers } = lineUp(i)
      expect(Math.sign(receivers[1].start.x)).toBe(slot === "left" ? -1 : 1)
      for (const receiver of receivers) for (let t = 0; t < 5; t += 0.1) expect(Math.abs(receiverAt(receiver, t).x)).toBeLessThan(26.65)
    })
  })
})

describe("the pocket", () => {
  const steps = Array.from({ length: 21 }, (_, i) => i / 20)

  it("has five blockers and four rushers, and drops back into a cup", () => {
    const { blockers, rushers } = pocketAt(0.6, 0)
    expect([blockers.length, rushers.length]).toEqual([5, 4])
    expect(blockers[0].z).toBeLessThan(blockers[2].z)
    expect(blockers[4].z).toBeLessThan(blockers[2].z)
    expect(blockers[2].z).toBeGreaterThan(-5)
  })

  it("lets only the free rusher reach the quarterback, and only at the end", () => {
    const close = ({ x, z }: { x: number; z: number }) => Math.hypot(x, z + 5) < 1.2
    for (const breaker of [-1, 0, 1, 2, 3]) {
      for (const used of steps) {
        pocketAt(used, breaker).rushers.forEach((spot, i) => expect(close(spot)).toBe(i === breaker && used === 1 ? true : close(spot) && i === breaker))
      }
    }
  })

  it("moves smoothly", () => {
    steps.slice(1).forEach((used, i) => {
      const [before, after] = [pocketAt(steps[i], 0), pocketAt(used, 0)]
      after.rushers.forEach((spot, n) => expect(Math.hypot(spot.x - before.rushers[n].x, spot.z - before.rushers[n].z)).toBeLessThan(1.6))
    })
  })
})

describe("how players move", () => {
  it("bounces from step to step while running, and stands still when stopped", () => {
    const beats = [0.5, 1.5, 2.5, 3.5].map(stride)
    expect(beats.map(({ frame }) => frame)).toEqual([1, 0, 2, 0])
    expect(beats.map(({ lift }) => lift > 0.1)).toEqual([false, true, false, true])
    // No jumps from one frame to the next, even at the fastest run
    for (let steps = 0; steps < 8; steps += 0.25) expect(Math.abs(stride(steps + 0.25).lift - stride(steps).lift)).toBeLessThan(0.06)
    expect([stepsAt(0), stepsAt(1), stepsAt(4.5), stepsAt(50)]).toEqual([0, 5, 10, 15])
  })

  it("keeps locked-up linemen shoving, and moving as a pair", () => {
    const at = (time: number) => pocketAt(0.5, -1, time)
    expect(at(1).blockers[1].z).not.toBeCloseTo(at(1.1).blockers[1].z, 2)
    for (const time of [0.5, 1, 1.5]) expect(at(time).rushers[1].z - at(time).blockers[1].z).toBeCloseTo(0.9)
  })

  it("draws the arms-out frames at the right size", () => {
    for (const facing of ["up", "down"] as const) {
      const rows = pushRows(facing, 1)
      expect(rows).toHaveLength(SPRITE.height)
      rows.forEach((row) => expect(row).toHaveLength(SPRITE.width))
    }
  })
})

describe("the scramble", () => {
  const far = [{ x: 0, z: 200 }]
  const go = (defenders: { x: number; z: number }[], steer: { x: number; z: number }, { spy = false, goal = 75, blockers = [] as { x: number; z: number }[], seconds = 30 } = {}) => {
    let run = startScramble({ x: 0, z: -5 }, { defenders, rushers: [], blockers, mode: "hard", spy })
    for (let t = 0; t < seconds && !run.end; t += 1 / 60) run = stepCarry(run, steer, defenders, goal, 1 / 60)
    return run
  }

  it("goes where it's steered, and stands still when it isn't", () => {
    expect(go(far, { x: 0, z: 1 }, { seconds: 1 }).runner.z).toBeGreaterThan(0)
    expect(go(far, { x: -1, z: 0 }, { seconds: 1 }).runner.x).toBeLessThan(-4)
    expect(go(far, { x: 0, z: 0 }, { seconds: 1 }).runner).toMatchObject({ x: 0, z: -5 })
  })
  it("ends with a tackle, the sideline or a touchdown", () => {
    const tackled = go([{ x: 0, z: 12 }], { x: 0, z: 1 })
    expect(tackled.end).toBe("tackled")
    expect(yardsRun(tackled, 75)).toBeLessThan(12)
    expect(go(far, { x: 1, z: 0 }).end).toBe("out")
    const score = go(far, { x: 0, z: 1 }, { goal: 9 })
    expect(score.end).toBe("score")
    expect(yardsRun(score, 9)).toBe(9)
  })
  it("gets caught sooner once they expect it", () => {
    const from = [{ x: 9, z: 10 }]
    expect(go(from, { x: 0, z: 1 }, { spy: true }).elapsed).toBeLessThan(go(from, { x: 0, z: 1 }).elapsed)
  })
  it("can't run through its own linemen", () => {
    const run = go(far, { x: 0, z: 1 }, { blockers: [{ x: 0, z: -2 }], seconds: 0.6 })
    expect(Math.hypot(run.runner.x, run.runner.z + 2)).toBeGreaterThanOrEqual(0.69)
  })
  it("scores yards and first downs without changing the passing streak", () => {
    const before = { ...newRun(), streak: 3 }
    const after = applyPlay(before, { kind: "run", yards: 11 })
    expect(after).toMatchObject({ ballOn: 36, down: 1, toGo: 10, streak: 3, score: Math.round(11 * SCORE.perYard * 1.5) })
    expect(applyPlay(before, { kind: "run", yards: -4 })).toMatchObject({ ballOn: 21, down: 2, toGo: 14, score: 0 })
    expect(applyPlay({ ...before, ballOn: 95, toGo: 5 }, { kind: "run", yards: 5 }).touchdowns).toBe(1)
  })
})

describe("juking and spinning", () => {
  const facing = (at: { x: number; z: number }) => ({
    ...startScramble({ x: 0, z: 5 }, { defenders: [at], rushers: [], blockers: [], mode: "hard" }),
    notice: [0],
  })
  const play = (run: ReturnType<typeof startScramble>, seconds: number) => {
    let next = run
    for (let t = 0; t < seconds; t += 1 / 60) next = stepCarry(next, { x: 0, z: 1 }, [{ x: 0, z: 0 }], 75, 1 / 60)
    return next
  }

  it("spins off a tackle, and leaves the tackler on the ground", () => {
    expect(play(facing({ x: 0, z: 6.2 }), 0.3).end).toBe("tackled")
    const spun = play(makeMove(facing({ x: 0, z: 6.2 }), "spin", 0), 0.3)
    expect(spun.end).toBeNull()
    expect(spun.defenders[0].down).toBe(true)
  })
  it("jukes the way it's told, or away from the closest chaser", () => {
    expect(play(makeMove(facing({ x: 9, z: 9 }), "juke", 1), 0.2).runner.x).toBeGreaterThan(1)
    expect(play(makeMove(facing({ x: 2, z: 7 }), "juke", 0), 0.2).runner.x).toBeLessThan(-1)
  })
  it("only fools defenders who are close", () => {
    expect(makeMove(facing({ x: 0, z: 6.5 }), "juke", 1).defenders[0].dazed).toBeGreaterThan(0)
    expect(makeMove(facing({ x: 0, z: 12 }), "juke", 1).defenders[0].dazed).toBeUndefined()
  })
  it("needs a moment between moves, and tires you out", () => {
    const once = makeMove(facing({ x: 0, z: 30 }), "spin", 0)
    expect(makeMove(once, "juke", 0)).toBe(once)
    expect(once.tired).toBeGreaterThan(0)
    expect(makeMove(play(once, SCRAMBLE.spin.recharge + 0.1), "juke", 0).move?.kind).toBe("juke")
  })
})

describe("hard passing", () => {
  it("makes a defender near the ball count for more, but never touches an open throw", () => {
    const at = { x: 0, z: 10 }
    const caught = (mode: "easy" | "hard", defender: { x: number; z: number }) =>
      resolvePass(at, [at], [defender], { random: () => 0.5, tight: MODES[mode].tight }).kind === "complete"
    const near = { x: 0.95, z: 10 }
    expect([caught("easy", near), caught("hard", near)]).toEqual([true, false])
    expect(caught("hard", { x: 5, z: 10 })).toBe(true)
  })
  it("reaches a little further for a ball going past", () => {
    let more = 0
    for (let play = 0; play < 22; play++) for (const receiver of [0, 1, 2]) for (const time of [0.9, 1.5, 2.1]) {
      const plan = setUp(play, "cover3", play, { spread: 0.68, mode: "hard" })
      const flight = throwTo(plan, receiver, time, "bullet")
      const [usual, longer] = [inTheLane(plan, flight), inTheLane(plan, flight, MODES.hard.arms)]
      if (usual) expect(longer).not.toBeNull()
      else if (longer) more++
    }
    expect(more).toBeGreaterThan(0)
    expect(MODES.easy.arms).toBeLessThan(0)
  })
})
