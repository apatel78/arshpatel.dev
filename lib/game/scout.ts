import { SCOUT } from "./config"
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
