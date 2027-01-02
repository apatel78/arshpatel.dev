import type { Mode } from "./config"
import type { PlayOutcome } from "./downs"
import { applyPlay, newRun, type Run } from "./drive"

// The leaderboard's rules. The browser sends what happened on each play, never a score:
// the server plays it back through the same rules as the game and works the score out itself.
// These are checks that a run is believable, not proof that it was played: someone could still make one up.
// Proving it would take replaying every key press from a seed the server picked.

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
const HIGHEST = 50_000 // in thousands of simulated games, even a near perfect player stayed under 42,000
export const TICKET_HOURS = 3 // the plays wait to be picked for as long as the player likes

// Rude words, slurs and the usual ways around a list like this. Checked on the server as well as in the browser.
const RUDE = `ANL ANS ANU ASS AZZ BCH BJS BUM CLT CNT COC COK COQ CUK CUM CUN DCK DIC DIE DIK DIX DYK FAG FAP FCK FFS FGT FKU FML FUC FUK FUQ FUX FVK
  GAY GFY GOK GUK HOE JAP JEW JIZ JZZ KKK KMS KNT KOK KUM KUK KYK KYS MLF NAZ NGA NGG NGR NIG NIP NZI PED PDO PEE PIS PNS POO POS PSS PUS
  RAP RPE RTD SEX SHT SLT SLU SOB SPC SPK STF SUC SUK SXX TIT TRN TTS TWT VAG VAJ WNK WOG WOP WHR WTF XXX CNK FGG FKK JWS SHI`
// Nothing typed here can run in the database, but these would look like someone trying.
const DATABASE = "ADD DEL SET SQL USE"
const BLOCKED = new Set(`${RUDE} ${DATABASE}`.split(/\s+/))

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

/**
 * The least time a play can take: on the clock, and in all. The clock waits during a run after a catch.
 * Set a little under the quickest of about 60,000 simulated plays, so a real one is never refused.
 */
function quickest(play: PlayOutcome) {
  let clock = QUICKEST
  let after = 0
  if (play.kind === "sack") clock = 1.5
  if (play.kind === "run") clock = 0.5 + Math.max(0, play.yards) / 10
  if (play.kind === "complete") {
    after = Math.max(0, Math.min(play.after ?? 0, play.yards))
    clock = Math.max(QUICKEST, 0.25 + (play.yards - after) / 14)
  }
  return { clock, all: clock + after / 12 }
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
    const need = quickest(played!.outcome)
    if (used < need.clock && left > 0) return null
    least += Math.max(used - need.clock, 0) + need.all + BETWEEN
    run = applyPlay({ ...run, secondsLeft: left }, played!.outcome)
  }
  return run.over && run.score <= HIGHEST && least <= elapsed + SLACK ? run : null
}
