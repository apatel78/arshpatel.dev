import { FIELD, PASSES, SHORT, THROW } from "./config"
import { type Flight, type Plan, type Receiver, receiverAt } from "./routes"
import { QB_DEPTH } from "./view"

export interface Point {
  x: number
  z: number
}

export type Touch = keyof typeof PASSES

/** Out in front of a receiver on a deep route, but never out of bounds or past the end zone. */
function ahead(receiver: Receiver, target: Point, at: number): Point {
  const { from, full, yards } = THROW.lead
  const lead = yards * Math.min(1, Math.max(0, (target.z - from) / (full - from)))
  const before = receiverAt(receiver, at - 0.05)
  const [vx, vz] = [(target.x - before.x) / 0.05, (target.z - before.z) / 0.05]
  const speed = Math.hypot(vx, vz)
  // Someone cutting across, or stopped, wants the ball right at them.
  if (!lead || vz < speed * 0.6 || speed < 1) return target
  const x = target.x + (vx / speed) * lead
  const z = target.z + (vz / speed) * lead
  return Math.abs(x) > FIELD.halfWidth - 1 || z > (receiver.maxZ ?? Infinity) ? target : { x, z }
}

/** Leads a receiver: finds where they'll be when the ball gets there, and throws it to that spot. */
export function throwTo({ receivers }: Plan, receiver: number, thrownAt: number, touch: Touch, hurry = 0, weak = 0): Flight {
  const { base, perYard, reach, readTime } = PASSES[touch]
  let time = base
  let target = receiverAt(receivers[receiver], thrownAt)
  for (let i = 0; i < 12; i++) {
    time = base + Math.hypot(target.x, target.z + QB_DEPTH) * perYard
    target = receiverAt(receivers[receiver], thrownAt + time)
  }
  if (touch === "lob") target = ahead(receivers[receiver], target, thrownAt + time)
  // Too far for this kind of throw, or thrown with a rusher in your face, or weak yards short of a good throw: it comes down short.
  const distance = Math.hypot(target.x, target.z + QB_DEPTH)
  const missing = Math.max(0, distance - reach) + hurry * THROW.hurriedYards + weak
  const share = Math.max(0.2, 1 - missing / distance)
  return {
    receiver,
    thrownAt,
    time,
    readTime,
    target: { x: target.x * share, z: (target.z + QB_DEPTH) * share - QB_DEPTH },
    short: Math.min(1, Math.max(0, (missing - SHORT.startAt) / (SHORT.fullAt - SHORT.startAt))),
  }
}

/** Where the ball is t seconds after release. It always comes down to catching height at the target. */
export function ballAt({ target, time }: Flight, t: number) {
  const { gravity, releaseHeight, catchHeight } = THROW
  const up = (catchHeight - releaseHeight) / time + (gravity * time) / 2
  return {
    x: (target.x * t) / time,
    y: releaseHeight + up * t - (gravity * t ** 2) / 2,
    z: ((target.z + QB_DEPTH) * t) / time - QB_DEPTH,
  }
}

/** How hurried a throw is, from 0 to 1, for the share of the pocket time that's gone. */
export const hurryAt = (share: number) => Math.min(1, Math.max(0, (share - THROW.hurried) / (1 - THROW.hurried)))
