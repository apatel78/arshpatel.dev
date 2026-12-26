import { describe, expect, it } from "vitest"
import { DRIVE, THROW } from "./config"
import { applyPlay, newRun, pocketSeconds, situation, tick } from "./drive"
import { resolvePass } from "./pass"
import { defenderAt, defenderOnPass, PLAYS, receiverAt } from "./routes"
import { ballAt, throwFromDrag } from "./throw"
import { QB_DEPTH, viewFor } from "./view"

const always = (value: number) => () => value

describe("throwing", () => {
  it("cancels a tiny or upward drag", () => {
    expect(throwFromDrag(0, 0.01)).toBeNull()
    expect(throwFromDrag(0, -0.2)).toBeNull()
  })

  it("lands at the target at catching height, for any power and aim", () => {
    for (const [dx, dy] of [[0, 0.05], [0.05, 0.2], [-0.1, 0.3], [0, 0.35], [0, 2]]) {
      const pass = throwFromDrag(dx, dy)!
      const end = ballAt(pass, pass.flightTime)
      expect(end.x).toBeCloseTo(pass.target.x)
      expect(end.z).toBeCloseTo(pass.target.z)
      expect(end.y).toBeCloseTo(THROW.catchHeight)
    }
  })

  it("aims opposite the drag and never past full power", () => {
    expect(throwFromDrag(0.1, 0.2)!.target.x).toBeLessThan(0)
    expect(throwFromDrag(0, 5)!.target.z).toBeCloseTo(THROW.maxDistance)
  })

  it("keeps the ball in the air for a believable time", () => {
    expect(throwFromDrag(0, 0.1)!.flightTime).toBeLessThan(1.3)
    expect(throwFromDrag(0, 0.35)!.flightTime).toBeGreaterThan(2)
    expect(throwFromDrag(0, 0.35)!.flightTime).toBeLessThan(3.5)
  })
})

describe("routes", () => {
  it("starts every receiver on the line and keeps them in bounds", () => {
    for (const play of PLAYS) {
      for (const receiver of play.receivers) {
        expect(receiverAt(receiver, 0)).toEqual(receiver.start)
        for (let t = 0; t < 6; t += 0.25) expect(Math.abs(receiverAt(receiver, t).x)).toBeLessThanOrEqual(27)
      }
    }
  })

  it("gives every play someone to throw to before the sack", () => {
    for (const play of PLAYS) {
      const gaps = play.receivers.flatMap((receiver) =>
        [1, 1.5, 2, 2.5, 3].map((t) => {
          const a = receiverAt(receiver, t)
          const b = defenderAt(receiver, t)
          return Math.hypot(a.x - b.x, a.z - b.z)
        }),
      )
      expect(Math.max(...gaps)).toBeGreaterThan(2)
    }
  })
})

describe("defenders", () => {
  const receiver = PLAYS[1].receivers[0]
  const spot = { x: -12, z: 20 }
  const gapTo = (flight: number) => {
    const at = defenderOnPass(receiver, 1, flight, spot)
    const covering = defenderAt(receiver, 1 + flight)
    return [at, covering].map((p) => Math.hypot(p.x - spot.x, p.z - spot.z))
  }
  it("hold their man on a quick throw and close on a long one", () => {
    const [quick, quickCover] = gapTo(0.4)
    expect(quick).toBeCloseTo(quickCover)
    const [long, longCover] = gapTo(2)
    expect(long).toBeLessThan(longCover)
  })
})

describe("passes", () => {
  const target = { x: 0, z: 15 }
  const far = { x: 20, z: 40 }

  it("completes to an open receiver and adds yards after the catch", () => {
    expect(resolvePass(target, [far, target], [far], always(0.5))).toEqual({ kind: "complete", receiver: 1, yards: 18 })
  })
  it("falls incomplete with nobody near, or out of bounds", () => {
    expect(resolvePass(target, [far], [far], always(0)).kind).toBe("incomplete")
    expect(resolvePass({ x: 30, z: 10 }, [{ x: 30, z: 10 }], [far], always(0)).kind).toBe("incomplete")
  })
  it("can be intercepted when only the defender is there", () => {
    expect(resolvePass(target, [far], [target], always(0.1))).toEqual({ kind: "intercepted", defender: 0 })
  })
  it("makes a covered catch harder than an open one", () => {
    expect(resolvePass(target, [target], [far], always(0.7)).kind).toBe("complete")
    expect(resolvePass(target, [target], [target], always(0.7)).kind).toBe("incomplete")
  })
})

describe("the drive", () => {
  it("moves the chains", () => {
    const run = applyPlay(newRun(), { kind: "complete", yards: 12 })
    expect(run).toMatchObject({ ballOn: 37, down: 1, toGo: 10, score: 145, streak: 1 })
  })
  it("counts downs, then ends the run on fourth", () => {
    let run = newRun()
    for (let i = 0; i < 3; i++) run = applyPlay(run, { kind: "incomplete" })
    expect(run).toMatchObject({ down: 4, over: null })
    expect(applyPlay(run, { kind: "incomplete" }).over).toBe("downs")
  })
  it("scores a touchdown, resets the ball and speeds up the rush", () => {
    const run = applyPlay(newRun(), { kind: "complete", yards: 90 })
    expect(run).toMatchObject({ ballOn: 25, down: 1, touchdowns: 1, score: 750 + 25 + 500 })
    expect(pocketSeconds(run)).toBeLessThan(pocketSeconds(newRun()))
  })
  it("loses yards on a sack but never past the goal line", () => {
    expect(applyPlay(newRun(), { kind: "sack" })).toMatchObject({ ballOn: 19, down: 2, toGo: 16 })
    expect(applyPlay({ ...newRun(), ballOn: 3 }, { kind: "sack" }).ballOn).toBe(1)
  })
  it("ends on an interception, or after the last play when time is up", () => {
    expect(applyPlay(newRun(), { kind: "intercepted" }).over).toBe("interception")
    const late = tick(newRun(), DRIVE.runSeconds + 1)
    expect(late.over).toBeNull()
    expect(applyPlay(late, { kind: "incomplete" }).over).toBe("time")
  })
  it("describes the situation", () => {
    expect(situation(newRun())).toBe("1st & 10 at OWN 25")
    expect(situation({ ...newRun(), ballOn: 94, down: 3, toGo: 6 })).toBe("3rd & goal at OPP 6")
  })
})

describe("the view", () => {
  it("keeps every receiver in view from one second after the snap", () => {
    for (const aspect of [0.45, 0.5, 0.6, 0.8, 1, 1.4, 1.8, 2.4]) {
      const { fov, back, spread } = viewFor(aspect)
      const edge = Math.tan((fov * Math.PI) / 360) * aspect
      for (const { receivers } of PLAYS) {
        for (const receiver of receivers) {
          for (let t = 1; t <= 3.6; t += 0.2) {
            const at = receiverAt({ ...receiver, spread }, t)
            expect(Math.abs(at.x) / (at.z + QB_DEPTH + back)).toBeLessThan(edge)
          }
        }
      }
    }
  })
})
