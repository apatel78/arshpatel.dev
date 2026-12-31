import { DRIVE } from "./config"
import type { Point } from "./throw"

// The pocket: five blockers and a four-man rush. The blockers give ground into a
// cup around the quarterback, ends go wide around the tackles, tackles push up
// the middle, and somebody gets home when time runs out.

const LINE = [-3.6, -1.8, 0, 1.8, 3.6] // left tackle to right tackle, yards from the ball
const RUSH = [-4.7, -1, 1, 4.7] // end, tackle, tackle, end
export const AGAINST = [0, 1, 3, 4] // the blocker each rusher meets

/** Seconds before the rush gets home. */
export const pocketSeconds = (blitz = false) => DRIVE.pocketSeconds * (blitz ? DRIVE.blitzPocket : 1)

const mix = (from: number, to: number, share: number) => from + (to - from) * share

/**
 * Where the linemen are, and how far the free rusher has got, from 0 to 1. used is how much of the time before a sack has gone, from 0 to 1.
 * time is seconds since the snap, for the shoving back and forth.
 * breaker is the rusher who gets free at the end, or -1 when a blitzer does instead.
 */
export function pocketAt(used: number, breaker: number, time = 0): { blockers: Point[]; rushers: Point[]; free: number } {
  const set = 1 - (1 - used) ** 2 // quick off the ball, then holding on
  // Each pair shoves as one: small quick pushes on top of a slower back and forth
  const shove = (i: number) => {
    const grip = Math.min(1, time / 0.3)
    return { x: Math.sin(time * 5 + i * 1.9) * 0.1 * grip, z: (Math.sin(time * 13 + i * 2.3) * 0.08 + Math.sin(time * 4 + i * 1.3) * 0.14) * grip }
  }
  const blockers = LINE.map((x, i) => {
    const out = Math.abs(x) / 3.6 // 0 for the center, 1 for a tackle
    const push = shove(i)
    return { x: x * (1 + 0.1 * out * set) + push.x, z: -0.6 - 0.3 * out - set * (1.4 + 1.2 * out) + push.z }
  })
  const loose = breaker < 0 ? 0 : Math.max(0, (used - 0.7) / 0.3)
  const rushers = RUSH.map((x, i) => {
    const side = Math.sign(x)
    const blocker = blockers[AGAINST[i]]
    const end = Math.abs(x) > 3
    const met = Math.min(1, used / 0.2)
    const at = { x: mix(x, blocker.x + side * (end ? 0.95 : -0.85), met), z: mix(0.9, blocker.z + (end ? 0.6 : 0.9), met) }
    const free = i === breaker ? loose : 0
    // Around the outside or through the gap, then at the quarterback
    return { x: mix(at.x, side * 0.5, free * free), z: mix(at.z, -4.3, free) }
  })
  return { blockers, rushers, free: loose }
}
