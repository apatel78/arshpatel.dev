import { THROW } from "./config"

export interface Point {
  x: number
  z: number
}

export interface Throw {
  target: Point
  velocity: { x: number; y: number; z: number }
  flightTime: number
}

const rad = (degrees: number) => (degrees * Math.PI) / 180
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const mix = (from: number, to: number, amount: number) => from + (to - from) * amount

/**
 * Turns a slingshot drag into a throw. Pull down for power and sideways to aim
 * the other way. dx and dy are shares of the screen height, with down positive,
 * so the feel is the same on every screen. Returns null for a cancelled throw.
 */
export function throwFromDrag(dx: number, dy: number): Throw | null {
  const pull = Math.hypot(dx, dy)
  if (pull < THROW.cancelDrag || dy <= 0) return null

  const power = clamp((pull - THROW.cancelDrag) / (THROW.fullDrag - THROW.cancelDrag), 0, 1)
  const aim = clamp(Math.atan2(-dx, dy), -rad(THROW.maxAim), rad(THROW.maxAim))
  const distance = mix(THROW.minDistance, THROW.maxDistance, power)
  const angle = rad(mix(THROW.minAngle, THROW.maxAngle, power))

  // Speed needed to come down to catching height at that distance.
  const drop = THROW.releaseHeight - THROW.catchHeight
  const speed = Math.sqrt(
    (THROW.gravity * distance ** 2) / (2 * Math.cos(angle) ** 2 * (distance * Math.tan(angle) + drop)),
  )
  const flat = speed * Math.cos(angle)

  return {
    target: { x: Math.sin(aim) * distance, z: Math.cos(aim) * distance },
    velocity: { x: Math.sin(aim) * flat, y: speed * Math.sin(angle), z: Math.cos(aim) * flat },
    flightTime: distance / flat,
  }
}

/** Where the ball is t seconds after release, measured from the quarterback. */
export function ballAt(pass: Throw, t: number) {
  return {
    x: pass.velocity.x * t,
    y: THROW.releaseHeight + pass.velocity.y * t - (THROW.gravity * t ** 2) / 2,
    z: pass.velocity.z * t,
  }
}
