import { BACK, SCOUT, SCRAMBLE } from "./config"
import type { PlayOutcome } from "./downs"
import { PLAYS, type RouteName } from "./routes"

// What the defense has learned about the quarterback: catches they've given up lately.

export interface Caught {
  play: number
  receiver: number
  route: RouteName
}

/** Adds a catch, and forgets the oldest ones. */
export function remember(tape: Caught[], play: number, receiver: number): Caught[] {
  const route = PLAYS[play % PLAYS.length].routes[receiver]
  return [...tape, { play: play % PLAYS.length, receiver, route }].slice(-SCOUT.tape)
}

/** The receiver the defense will take away on this play, if any. Only the most expected one: with two gone, there was often nobody to find. */
export function watched(tape: Caught[], play: number): number[] {
  const { sameThrow, sameReceiver, sameRoute } = SCOUT
  const { routes } = PLAYS[play % PLAYS.length]
  const seen = (recent: number, match: (caught: Caught) => boolean) => tape.slice(-recent).filter(match).length
  return [0, 1, 2]
    .map((receiver) => ({
      receiver,
      sure: Math.max(
        seen(SCOUT.tape, (caught) => caught.play === play % PLAYS.length && caught.receiver === receiver) / sameThrow.catches,
        seen(sameReceiver.of, (caught) => caught.receiver === receiver) / sameReceiver.catches,
        seen(sameRoute.of, (caught) => caught.route === routes[receiver]) / sameRoute.catches,
      ),
    }))
    .filter(({ sure }) => sure >= 1)
    .sort((a, b) => b.sure - a.sure)
    .slice(0, 1)
    .map(({ receiver }) => receiver)
}

/** Adds whether a play was a good scramble, and forgets the oldest ones. */
export const rememberRun = (legs: boolean[], play: PlayOutcome) =>
  [...legs, play.kind === "run" && !play.by && play.yards >= SCRAMBLE.good].slice(-SCRAMBLE.expected.of)

/** Whether they've seen enough good scrambles lately to expect another. */
export const expectsRun = (legs: boolean[]) => legs.filter(Boolean).length >= SCRAMBLE.expected.times

/** Adds whether a play was a handoff, and forgets the oldest ones. */
export const rememberHandoff = (ground: boolean[], play: PlayOutcome) => [...ground, play.kind === "run" && play.by === "back"].slice(-BACK.expected.of)

/** Whether they've seen enough handoffs lately to crowd the line. */
export const expectsHandoff = (ground: boolean[]) => ground.filter(Boolean).length >= BACK.expected.times
