import { afterEach, describe, expect, it, vi } from "vitest"
import type { PlayOutcome } from "./downs"
import { applyPlay, newRun, tick } from "./drive"
import { initialsFrom, makesTop, type Played, replay, TOP } from "./leaderboard"
import { dice } from "./rng"
import { newTicket, readTicket } from "../tickets"
import { saveScore, topScores } from "../scores"
import { tooMany } from "../people"
import { GET as getScores } from "../../app/api/play/scores/route"
import { POST as postScore } from "../../app/api/play/score/route"

vi.mock("next/cache", () => ({ revalidateTag: () => {}, unstable_cache: (read: unknown) => read }))

/** A whole run the way the game plays it, and what the browser would send. */
function playRun(seed: number) {
  const random = dice(seed)
  const plays: Played[] = []
  let run = newRun()
  let real = 0
  while (!run.over) {
    for (let time = 0; time < 4.1 + random() * 2; time += 1 / 60) run = tick(run, 1 / 60)
    const yards = Math.round(random() * 40) - 5
    const outcomes: PlayOutcome[] = [
      { kind: "complete", yards, after: Math.max(0, yards - 10) }, { kind: "run", yards }, { kind: "run", yards, by: "back" },
      { kind: "incomplete" }, { kind: "sack" }, { kind: "intercepted" }, { kind: "fumbled", yards },
    ]
    const outcome = outcomes[Math.floor(random() * outcomes.length)]
    plays.push({ left: run.secondsLeft, outcome })
    run = applyPlay(run, outcome)
    real += 11
  }
  return { run, plays, real }
}

describe("playing a run back", () => {
  it("gets the same score as the game, after a trip through JSON", () => {
    for (let seed = 0; seed < 200; seed++) {
      const { run, plays, real } = playRun(seed)
      expect(replay(JSON.parse(JSON.stringify(plays)), real)).toEqual(run)
    }
  })
  it("turns away runs that didn't finish, went too fast or were made up", () => {
    const { plays, real } = playRun(3)
    const change = (played: unknown) => [played, ...plays.slice(1)]
    expect(replay(plays, 20)).toBeNull()
    expect(replay(plays.slice(0, -1), real)).toBeNull()
    expect(replay([...plays, plays[0]], real)).toBeNull()
    for (const bad of [null, "x", {}, [], [null], change({ left: 999, outcome: { kind: "sack" } }), change({ left: 135, outcome: { kind: "sack" } }),
      change({ left: -1, outcome: { kind: "sack" } }), change({ left: 130, outcome: { kind: "complete", yards: 5000 } }),
      change({ left: 130, outcome: { kind: "complete", yards: 1.5 } }), change({ left: 130, outcome: { kind: "field goal" } }), change({ left: 130 })]) {
      expect(replay(bad, 9999)).toBeNull()
    }
  })
})

it("turns away runs made of plays nobody could make", () => {
  /** A run of one big play after another, each taking this many seconds. */
  const fake = (outcome: PlayOutcome, seconds: number) => {
    const plays: Played[] = []
    for (let run = newRun(); !run.over; run = applyPlay({ ...run, secondsLeft: plays.at(-1)!.left }, outcome)) plays.push({ left: Math.max(0, run.secondsLeft - seconds), outcome })
    return plays
  }
  const bomb: PlayOutcome = { kind: "complete", yards: 75 }
  expect(replay(fake(bomb, 1), 9999)).toBeNull() // too quick
  expect(replay(fake({ kind: "run", yards: 75, by: "back" }, 3), 9999)).toBeNull()
  expect(replay(fake({ ...bomb, after: 75 }, 0.5), 9999)).toBeNull() // too many points
  expect(replay(fake({ ...bomb, after: 75 }, 5), 120)).toBeNull() // the runs after the catch need time too
  expect(replay(fake({ kind: "complete", yards: 12, after: 4 }, 2), 9999)).not.toBeNull()
})

describe("getting on the board", () => {
  it("takes three letters, and not rude ones", () => {
    expect(initialsFrom("ARS")).toBe("ARS")
    for (const bad of ["AR", "ars", "ARSH", "A1B", "ASS", 5, null, "ABC\n"]) expect(initialsFrom(bad)).toBeNull()
  })
  it("turns away rude words, near misses and database words", () => {
    for (const bad of ["FUK", "FCK", "CNT", "DIK", "NGA", "FAG", "SHT", "XXX", "SQL", "ADD", "SET"]) expect(initialsFrom(bad), bad).toBeNull()
    for (const fine of ["ARS", "ABC", "JON", "SAM", "MAX", "LEE", "KIM", "DAN", "AJP"]) expect(initialsFrom(fine), fine).toBe(fine)
  })
  it("turns away rude words and database commands at the server, whatever the page allows, and saves nothing", async () => {
    vi.stubEnv("DATABASE_URL", "")
    const now = Date.now()
    const { plays, run } = Array.from({ length: 50 }, (_, seed) => playRun(seed)).find(({ run }) => run.score > 0)!
    const ticket = newTicket("hard", now - 1800_000)
    let visitor = 0
    const send = (initials: unknown) =>
      postScore(new Request("http://localhost", { method: "POST", headers: { "x-forwarded-for": `9.9.9.${visitor++}` }, body: JSON.stringify({ ticket, plays, initials }) }))
    for (const bad of ["FUK", "fuk", "SQL", "DROP TABLE scores", "ABC'; DROP TABLE scores;--", "' OR 1=1 --", "A'B", "AB;", "ＡＢＣ", "ABC\n", ["ABC"], { raw: "ABC" }, null]) {
      expect((await send(bad)).status, String(bad)).toBe(400)
    }
    expect((await topScores()).hard).toEqual([])
    expect((await send("ABC")).status).toBe(200)
    expect((await topScores()).hard).toEqual([{ initials: "ABC", score: run.score, touchdowns: run.touchdowns }])
    vi.unstubAllEnvs()
    delete (globalThis as { scoreMemory?: unknown }).scoreMemory
  })
  it("needs a score above zero that beats the last one", () => {
    const full = Array.from({ length: TOP }, (_, i) => ({ initials: "ABC", score: 1000 - i * 10, touchdowns: 0 }))
    expect([makesTop([], 0), makesTop([], -50), makesTop([], 5), makesTop(full, 910), makesTop(full, 911)]).toEqual([false, false, true, false, true])
  })
})

describe("tickets", () => {
  it("says which mode and how long ago, and can't be changed, reused for days or forged", () => {
    const ticket = newTicket("hard", 1_000_000)
    expect(readTicket(ticket, 1_060_000)).toMatchObject({ mode: "hard", elapsed: 60 })
    for (const bad of [ticket.replace("hard", "easy"), ticket.replace("1000000", "1"), ticket.slice(0, -1), "", "a.b.c.d", null]) expect(readTicket(bad, 1_060_000)).toBeNull()
    expect(readTicket(ticket, 1_000_000 + 4 * 3600_000)).toBeNull()
    expect(readTicket(ticket, 0)).toBeNull()
  })
})

describe("keeping scores without a database", () => {
  afterEach(() => vi.unstubAllEnvs())
  it("sorts them, keeps the modes apart, marks your own and saves a run once", async () => {
    vi.stubEnv("DATABASE_URL", "")
    const save = (id: string, score: number, mode: "easy" | "hard" = "easy") => saveScore({ id, mode, initials: "ABC", score, touchdowns: 1 })
    for (let i = 0; i < 12; i++) await save(`e${i}`, 100 + i)
    await save("e11", 9999)
    await save("h", 5, "hard")
    const boards = await topScores("e11")
    expect(boards.easy).toHaveLength(TOP)
    expect(boards.easy[0]).toEqual({ initials: "ABC", score: 111, touchdowns: 1, mine: true })
    expect(boards.easy[1]).toEqual({ initials: "ABC", score: 110, touchdowns: 1 })
    expect(boards.hard).toEqual([{ initials: "ABC", score: 5, touchdowns: 1 }])
  })
  it("won't pretend to save on the live site", async () => {
    vi.stubEnv("DATABASE_URL", "")
    vi.stubEnv("VERCEL", "1")
    await expect(topScores()).rejects.toThrow()
  })
})

it("slows down a visitor who asks too often, and nobody else", () => {
  const from = (ip: string) => new Request("http://localhost", { headers: { "x-forwarded-for": ip } })
  const tries = Array.from({ length: 13 }, () => tooMany(from("1.1.1.1"), 1000))
  expect(tries.filter(Boolean)).toHaveLength(1)
  expect(tooMany(from("2.2.2.2"), 1000)).toBe(false)
  expect(tooMany(from("1.1.1.1"), 62_000)).toBe(false)
})

it("doesn't let browsers or Vercel keep an old copy of the scores", async () => {
  vi.stubEnv("DATABASE_URL", "")
  expect((await getScores()).headers.get("Cache-Control")).toBe("no-store")
  vi.unstubAllEnvs()
})
