import { PASSES, SHORT, THROW } from "./config"
import { type Flight, type Plan, receiverAt } from "./routes"
import { QB_DEPTH } from "./view"

export interface Point {
  x: number
  z: number
}

export type Touch = keyof typeof PASSES

/** Leads a receiver: finds where they'll be when the ball gets there, and throws it to that spot. */
export function throwTo({ receivers }: Plan, receiver: number, thrownAt: number, touch: Touch, hurry = 0): Flight {
  const { base, perYard, reach, readTime } = PASSES[touch]
  let time = base
  let target = receiverAt(receivers[receiver], thrownAt)
  for (let i = 0; i < 12; i++) {
    time = base + Math.hypot(target.x, target.z + QB_DEPTH) * perYard
    target = receiverAt(receivers[receiver], thrownAt + time)
  }
  // Too far for this kind of throw, or thrown with a rusher in your face: it comes down short.
  const distance = Math.hypot(target.x, target.z + QB_DEPTH)
  const missing = Math.max(0, distance - reach) + hurry * THROW.hurriedYards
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
