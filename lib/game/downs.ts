import { DRIVE, FIELD } from "./config"
import type { Miss } from "./pass"

// Downs and distance: where the ball is, and what a play does to it. Nothing here knows about points or the clock.

export type PlayOutcome =
  | { kind: "complete"; yards: number; after?: number } // after is how many of those came on the run after the catch
  | { kind: "incomplete"; why?: Miss }
  | { kind: "sack" }
  | { kind: "run"; yards: number; by?: "back" } // without it, the quarterback
  | { kind: "intercepted" }
  | { kind: "fumbled"; yards: number } // where it came loose

/** Whether the other team got the ball in the middle of the play. */
export const lost = ({ kind }: PlayOutcome) => kind === "intercepted" || kind === "fumbled"

export interface Downs {
  ballOn: number // yards from our own goal line
  down: number
  toGo: number
}

/** First down here. Close to the goal line, there's less to go. */
export const firstDown = (ballOn: number): Downs => ({ ballOn, down: 1, toGo: Math.min(DRIVE.yardsToGain, FIELD.length - ballOn) })

/** Yards a play moves the ball, never past either goal line. */
export function yardsGained(ballOn: number, play: PlayOutcome) {
  if (play.kind === "sack") return -Math.min(DRIVE.sackYards, ballOn - 1)
  if (play.kind === "complete" || play.kind === "run") return Math.max(1 - ballOn, Math.min(play.yards, FIELD.length - ballOn))
  return 0
}

/** Moves the ball, and says what that means. After a touchdown or a failed last down, the down stays as it was. */
export function advance({ ballOn, down, toGo }: Downs, gained: number): { downs: Downs; next: "touchdown" | "first" | "down" | "turnover" } {
  const spot = ballOn + gained
  if (spot >= FIELD.length) return { downs: { ballOn: spot, down, toGo }, next: "touchdown" }
  if (gained >= toGo) return { downs: firstDown(spot), next: "first" }
  if (down >= DRIVE.downs) return { downs: { ballOn: spot, down, toGo }, next: "turnover" }
  return { downs: { ballOn: spot, down: down + 1, toGo: toGo - gained }, next: "down" }
}

/** For the scoreboard: "2nd & 7", or "2nd & goal". */
export const downName = ({ ballOn, down, toGo }: Downs) => `${["1st", "2nd", "3rd", "4th"][down - 1]} & ${ballOn + toGo >= FIELD.length ? "goal" : toGo}`

/** The yard line, by whose half it's in: "OPP 34". */
export const yardLine = (ballOn: number) => (ballOn === 50 ? "50" : ballOn < 50 ? `OWN ${ballOn}` : `OPP ${FIELD.length - ballOn}`)
