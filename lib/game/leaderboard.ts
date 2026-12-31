import type { Mode } from "./config"
import type { PlayOutcome } from "./downs"
import { applyPlay, newRun, type Run } from "./drive"

// The leaderboard's rules. The browser sends what happened on each play, never a score:
// the server plays it back through the same rules as the game and works the score out itself.

/** One play of a run: the clock when it ended, and how it went. */
export interface Played {
  left: number
  outcome: PlayOutcome
}

export interface TopScore {
  initials: string
  score: number
  touchdowns: number
  mine?: boolean // the one just saved
}
export type Boards = Record<Mode, TopScore[]>

export const TOP = 10
const QUICKEST = 0.3 // seconds off the clock that any play takes, unless time ran out
const BETWEEN = 1 // seconds that seeing a result, picking a play and snapping take at the very least
const SLACK = 5 // seconds the server's clock can start late, since the game doesn't wait for it
export const TICKET_HOURS = 3 // the plays wait to be picked for as long as the player likes

const BLOCKED = new Set(["ASS", "CUM", "COK", "DIK", "FAG", "FUC", "FUK", "FUX", "GAY", "JEW", "KKK", "KYS", "NGR", "NIG", "SEX", "TIT", "WTF"])

/** Three capital letters, or null. */
export const initialsFrom = (input: unknown) => (typeof input === "string" && /^[A-Z]{3}$/.test(input) && !BLOCKED.has(input) ? input : null)

export const isMode = (input: unknown): input is Mode => input === "easy" || input === "hard"

/** Whether a score gets on the board. */
export const makesTop = (board: TopScore[], score: number) => score > 0 && (board.length < TOP || score > board[TOP - 1].score)

const isYards = (value: unknown) => Number.isInteger(value) && Math.abs(value as number) <= 110

function isOutcome(input: unknown): input is PlayOutcome {
  if (typeof input !== "object" || input === null) return false
  const { kind, yards, after, by } = input as Record<string, unknown>
  if (kind === "incomplete" || kind === "sack" || kind === "intercepted") return true
  if (kind === "fumbled") return isYards(yards)
  if (kind === "run") return isYards(yards) && (by === undefined || by === "back")
  return kind === "complete" && isYards(yards) && (after === undefined || isYards(after))
}

/** Plays a run back. null unless it's a whole run that could have happened in this many seconds of real time. */
export function replay(plays: unknown, elapsed: number): Run | null {
  if (!Array.isArray(plays)) return null
  let run = newRun()
  let least = 0 // seconds of real time it must have taken
  for (const played of plays as (Played | null)[]) {
    const left = played?.left
    if (run.over || typeof left !== "number" || !(left >= 0 && left <= run.secondsLeft) || !isOutcome(played!.outcome)) return null
    const used = run.secondsLeft - left
    if (used < QUICKEST && left > 0) return null
    least += used + BETWEEN
    run = applyPlay({ ...run, secondsLeft: left }, played!.outcome)
  }
  return run.over && least <= elapsed + SLACK ? run : null
}
