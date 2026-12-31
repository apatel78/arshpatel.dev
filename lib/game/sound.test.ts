import { describe, expect, it } from "vitest"
import type { PlayOutcome } from "./downs"
import { planRun, runAt } from "./handoff"
import { dodge, isBullet, type LivePlay, luckOf, newPlay, pocketOf, scramble, stepPlay, throwBall } from "./live-play"
import { callPlay, playAt } from "./playcall"
import { crowdLevel, roarFor, SOUNDS, type SoundName, soundsOf } from "./sound"

const FRAME = 1 / 60
const ahead = { x: 0, z: 1 }

function lineUp(seed: number, handoff = false): LivePlay {
  const plan = callPlay(playAt(seed, 0), seed * 13, { spread: 0.68, maxZ: 84, mode: "easy" })
  const back = runAt(seed, 0)
  return newPlay({ plan, goal: 75, breaker: 0, spy: false, luck: luckOf(seed, 0), back, run: handoff ? planRun(back, plan, seed, false) : null })
}

/** Plays it to the end, doing something at a moment, and writes down every sound and when. */
function listen(from: LivePlay, at: number, act: (play: LivePlay) => LivePlay, toGo = 10) {
  const heard: { name: SoundName; time: number }[] = []
  let play = from
  let done = false
  while (!play.result || play.result.age < 1) {
    const before = play
    if (!done && play.time >= at) {
      play = act(play)
      done = true
    }
    play = stepPlay(play, ahead, FRAME)
    heard.push(...soundsOf(before, play, toGo).map((name) => ({ name, time: play.time })))
  }
  return { play, heard, names: heard.map(({ name }) => name) }
}
const plays = Array.from({ length: 30 }, (_, i) => lineUp(i + 1))

describe("what a play sounds like", () => {
  it("is a hit and a whistle for a sack, once each", () => {
    expect(listen(plays[0], 99, (play) => play).names).toEqual(["tackle", "whistle"])
  })
  it("tells a lob from a bullet", () => {
    expect(isBullet(plays[0], 0)).toBe(false)
    expect(listen(plays[0], 1, (play) => throwBall(play, 0, false)).names[0]).toBe("lob")
    expect(listen(plays[0], 1, (play) => throwBall(play, 0, true)).names[0]).toBe("bullet")
  })
  it("gives nothing away while the ball is in the air", () => {
    for (const from of plays) for (const receiver of [0, 1, 2]) {
      const { play, heard } = listen(from, pocketOf(from) * 0.6, (now) => throwBall(now, receiver, false))
      const { flight, settled } = play.pass ?? { flight: null, settled: null }
      if (!flight || !settled) continue // caught, and run with
      const during = heard.filter(({ time }) => time < flight.thrownAt + settled.at - FRAME)
      expect(during.map(({ name }) => name)).toEqual(["lob"])
    }
  })
  it("matches how each pass ended, with one end to every play", () => {
    const seen = new Set<string>()
    for (const from of plays) for (const receiver of [0, 1, 2]) {
      const { play, names } = listen(from, pocketOf(from) * 0.6, (now) => throwBall(now, receiver, true))
      const { outcome, touchdown } = play.result!
      seen.add(outcome.kind)
      expect(names.filter((name) => name === "whistle" || name === "touchdown")).toEqual([touchdown ? "touchdown" : "whistle"])
      expect(names.filter((name) => name === "catch").length).toBe(outcome.kind === "incomplete" ? 0 : 1)
      expect(names.includes("groan")).toBe(outcome.kind === "intercepted" || outcome.kind === "fumbled")
      expect(names.includes("firstDown")).toBe(outcome.kind === "complete" && !touchdown && outcome.yards >= 10)
      if (outcome.kind === "incomplete") expect(names.some((name) => name === "drop" || name === "knock")).toBe(true)
    }
    expect([...seen]).toEqual(expect.arrayContaining(["complete", "incomplete", "intercepted"]))
  })
  it("has a handoff, and a juke or a spin only when one happens", () => {
    const { names } = listen(lineUp(3, true), 1.6, (play) => dodge(play, "juke", 1))
    expect(names[0]).toBe("handoff")
    expect(names.filter((name) => name === "juke")).toHaveLength(1)
    const run = listen(plays[0], 1, scramble)
    expect(run.names[0]).toBe("handoff")
    expect(run.names).not.toContain("juke")
  })
})

describe("the crowd", () => {
  it("murmurs louder near the goal line, on fourth down and at the end", () => {
    const at = (ballOn: number, down: number, left: number, playing = true) => crowdLevel({ ballOn, down, toGo: 10 }, left, playing)
    for (const tense of [at(85, 1, 60), at(40, 4, 60), at(40, 1, 9)]) expect(tense).toBeGreaterThan(at(40, 1, 60))
    expect(at(95, 4, 3)).toBeCloseTo(1)
    expect(at(40, 1, 60, false)).toBeLessThan(at(40, 1, 60))
  })
  it("roars for a big play, more the longer it is, and never before it's over", () => {
    const after = (outcome: PlayOutcome, touchdown = false) => roarFor({ ...plays[0], result: { outcome, touchdown, receiver: -1, defender: -1, landing: null, age: 0 } })
    expect([9, 10, 25, 50].map((yards) => after({ kind: "run", yards }))).toEqual([0, 0.5, 0.8, 1])
    expect(after({ kind: "complete", yards: 3 }, true)).toBe(1)
    for (const outcome of [{ kind: "fumbled", yards: 60 }, { kind: "sack" }, { kind: "intercepted" }, { kind: "incomplete" }] as const) expect(after(outcome)).toBe(0)
    expect(roarFor(throwBall({ ...plays[0], time: 1 }, 0, false))).toBe(0)
  })
})

it("every sound is short, and none is too loud", () => {
  for (const notes of Object.values(SOUNDS)) for (const { at, lasts, loud, from, to = from, soft = 0 } of notes) {
    expect(at + lasts).toBeLessThan(3)
    expect(soft).toBeLessThan(lasts)
    expect(loud).toBeLessThanOrEqual(0.7)
    expect(Math.min(from, to)).toBeGreaterThan(40)
  }
})
