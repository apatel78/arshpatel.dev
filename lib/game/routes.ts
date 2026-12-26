import { PLAYERS } from "./config"
import type { Point } from "./throw"

export type RouteName = "slant" | "out" | "go" | "curl" | "post"

/** Points to run through, from where the receiver lines up. Positive x is toward the middle. */
const ROUTES: Record<RouteName, Point[]> = {
  slant: [{ x: 0, z: 3 }, { x: 16, z: 15 }],
  out: [{ x: 0, z: 10 }, { x: -7, z: 10 }],
  go: [{ x: 0, z: 60 }],
  curl: [{ x: 0, z: 12 }, { x: 1.5, z: 9 }],
  post: [{ x: 0, z: 14 }, { x: 14, z: 45 }],
}

export interface Receiver {
  start: Point
  route: RouteName
  spread?: number // 1 is full width, less is closer to the middle
}

/** Three receivers for each play, as [left, slot, right]. */
export const PLAYS: { name: string; receivers: Receiver[] }[] = [
  { name: "Quick slants", routes: ["slant", "out", "slant"] },
  { name: "Go deep", routes: ["go", "curl", "go"] },
  { name: "Post and curl", routes: ["post", "out", "curl"] },
  { name: "Outs", routes: ["out", "slant", "go"] },
].map(({ name, routes }) => ({
  name,
  receivers: [-18, -7, 18].map((x, i) => ({ start: { x, z: 0 }, route: routes[i] as RouteName })),
}))

/** Where a receiver is t seconds after the snap. They stop at the end of the route. */
export function receiverAt({ start: lineup, route, spread = 1 }: Receiver, t: number): Point {
  const start = { x: lineup.x * spread, z: lineup.z }
  const side = start.x < 0 ? 1 : -1
  let left = Math.max(0, t) * PLAYERS.receiverSpeed
  let at = start
  for (const step of ROUTES[route]) {
    const next = { x: start.x + step.x * side * spread, z: start.z + step.z }
    const length = Math.hypot(next.x - at.x, next.z - at.z)
    if (left < length) {
      const share = left / length
      return { x: at.x + (next.x - at.x) * share, z: at.z + (next.z - at.z) * share }
    }
    left -= length
    at = next
  }
  return at
}

/** The defender follows the receiver's path late and a little slower, from a few yards off. */
export function defenderAt(receiver: Receiver, t: number): Point {
  const behind = Math.max(0, t - PLAYERS.defenderReaction) * (PLAYERS.defenderSpeed / PLAYERS.receiverSpeed)
  const at = receiverAt(receiver, behind)
  const cushion = Math.max(0, PLAYERS.cushion * (1 - t / 2))
  return { x: at.x, z: at.z + cushion }
}

/**
 * Where a defender ends up when the ball comes down. They cover their receiver,
 * then break toward the landing spot while the ball is in the air, so long
 * throws give them more time to get there.
 */
export function defenderOnPass(receiver: Receiver, thrownAt: number, flightTime: number, target: Point): Point {
  const at = defenderAt(receiver, thrownAt + flightTime)
  const reach = Math.max(0, flightTime - PLAYERS.breakDelay) * PLAYERS.breakSpeed
  const distance = Math.hypot(target.x - at.x, target.z - at.z)
  if (distance <= reach) return target
  const share = reach / distance
  return { x: at.x + (target.x - at.x) * share, z: at.z + (target.z - at.z) * share }
}
