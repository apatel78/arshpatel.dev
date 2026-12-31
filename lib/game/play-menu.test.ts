import { describe, expect, it } from "vitest"
import type { Downs } from "./downs"
import { callName, callType, choicesFor, flip } from "./play-menu"
import { playAt, setUp } from "./playcall"
import { flipPlay, PLAYS, playOf, receiverAt } from "./routes"
import { remember, watched } from "./scout"

const at = (down: number, toGo: number, ballOn = 40) => ({ down, toGo, ballOn }) as Downs
const types = (count: number, downs: Downs, seed = 7) => choicesFor(seed, count, downs).map(callType)

describe("picking a play", () => {
  it("offers a run, a shorter pass and a deep one on a normal down", () => {
    expect(types(0, at(1, 10))).toEqual(["run", "short", "deep"])
    expect(types(1, at(2, 7))).toEqual(["run", "medium", "deep"])
  })

  it("fits the down and the field", () => {
    expect(types(0, at(3, 1))).toEqual(["run", "run", "short"])
    expect(types(0, at(1, 8, 92))).not.toContain("deep")
    const long = choicesFor(7, 0, at(3, 12))
    expect(long.map(callType)).toEqual(["run", "medium", "deep"])
    expect(callName(long[0])).toMatch(/^Draw/)
  })

  it("never offers the same play twice at once, and always the same three for the same moment", () => {
    for (let seed = 0; seed < 40; seed++)
      for (let count = 0; count < 30; count++)
        for (const downs of [at(1, 10), at(3, 1), at(4, 15), at(2, 6, 94)]) {
          const calls = choicesFor(seed, count, downs)
          expect(new Set(calls.map(callName)).size).toBe(3)
          expect(choicesFor(seed, count, downs)).toEqual(calls)
        }
  })

  it("goes through every deep play before one comes back", () => {
    const deep = PLAYS.filter((play) => play.depth === "deep").length
    const offered = Array.from({ length: deep }, (_, count) => callName(choicesFor(3, count, at(1, 10))[2]))
    expect(new Set(offered).size).toBe(deep)
  })

  it("offers every kind of run before one comes back", () => {
    const runs = Array.from({ length: 7 }, (_, count) => choicesFor(3, count, at(1, 10))[0])
    expect(new Set(runs.map((call) => call.kind === "run" && call.run.kind)).size).toBe(7)
  })
})

describe("flipping a play", () => {
  it("runs the same routes the other way, and flipping twice changes nothing", () => {
    PLAYS.forEach((_, i) => {
      const [one, other] = [i, flipPlay(i)].map((play) => setUp(play, "man", 5).receivers.map((receiver) => ({ ...receiver, jam: 0 })))
      for (const n of [0, 1, 2]) for (const t of [0, 1, 2.5]) {
        const [a, b] = [receiverAt(one[n], t), receiverAt(other[2 - n], t)]
        // The slot receiver stays the middle one
        expect(a.x).toBeCloseTo(-b.x)
        expect(a.z).toBeCloseTo(b.z)
      }
      expect(flipPlay(flipPlay(i))).toBe(i)
    })
    expect(playOf(flipPlay(PLAYS.findIndex(({ name }) => name === "Flood right"))).name).toBe("Flood left")
  })
  it("sends a run to the other side", () => {
    for (let count = 0; count < 7; count++) {
      const call = choicesFor(2, count, at(1, 10))[0]
      expect(callName(flip(call))).not.toBe(callName(call))
      expect(flip(flip(call))).toEqual(call)
    }
  })
  it("doesn't fool a defense that has learned the throw", () => {
    const play = playAt(1, 0)
    const tape = remember(remember([], play, 0), play, 0)
    expect(watched(tape, play)).toEqual([0])
    expect(watched(tape, flipPlay(play))).toEqual([2])
  })
})
