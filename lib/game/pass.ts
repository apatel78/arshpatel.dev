import { CATCH, FIELD, PLAYERS } from "./config"
import type { Point } from "./throw"

export type PassResult =
  | { kind: "complete"; receiver: number; yards: number }
  | { kind: "incomplete" }
  | { kind: "intercepted"; defender: number }

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

function closest(target: Point, players: Point[]) {
  return players.reduce(
    (best, player, index) => {
      const distance = gap(target, player)
      return distance < best.distance ? { index, distance } : best
    },
    { index: -1, distance: Infinity },
  )
}

/** Decides a pass when the ball comes down. random returns 0 to 1, so tests can fix it. */
export function resolvePass(
  target: Point,
  receivers: Point[],
  defenders: Point[],
  random: () => number = Math.random,
): PassResult {
  if (Math.abs(target.x) > FIELD.halfWidth) return { kind: "incomplete" }

  const receiver = closest(target, receivers)
  const defender = closest(target, defenders)
  const pressure = Math.max(0, 1 - defender.distance / CATCH.contestRadius)

  if (receiver.distance <= CATCH.radius) {
    const chance =
      CATCH.openChance -
      CATCH.edgePenalty * (receiver.distance / CATCH.radius) -
      CATCH.contestPenalty * pressure
    if (random() < chance) {
      const openness = Math.min(1, defender.distance / 6)
      const extra = PLAYERS.yardsAfterCatch * openness * random()
      return { kind: "complete", receiver: receiver.index, yards: Math.round(target.z + extra) }
    }
  }

  // A defender only has a play on the ball when they are closer to it.
  if (pressure > 0 && defender.distance < receiver.distance && random() < CATCH.interceptionChance * pressure) {
    return { kind: "intercepted", defender: defender.index }
  }
  return { kind: "incomplete" }
}
