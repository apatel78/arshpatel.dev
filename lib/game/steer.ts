import type { Point } from "./throw"

// Keys and drags, turned into the way a receiver runs after a catch. x is right and z is downfield.

export const DEAD = 0.3 // a drag shorter than this share of a full one doesn't count
const UPFIELD = 0.35 // how much a receiver still heads upfield when the player only steers sideways

const RUN_KEYS = { left: ["ArrowLeft", "a"], right: ["ArrowRight", "d"], up: ["ArrowUp", "w"], down: ["ArrowDown", "s"] }

/** Which way the held keys point. Ignored ones don't count. */
export function keysToward(held: ReadonlySet<string>, ignored?: ReadonlySet<string>): Point {
  const on = (names: string[]) => (names.some((name) => held.has(name) && !ignored?.has(name)) ? 1 : 0)
  return { x: on(RUN_KEYS.right) - on(RUN_KEYS.left), z: on(RUN_KEYS.up) - on(RUN_KEYS.down) }
}

/** The keys that were for looking around when the ball was caught. They don't steer until they're pressed again. Up already means upfield. */
export const lookKeys = (held: ReadonlySet<string>) => new Set([...held].filter((name) => !RUN_KEYS.up.includes(name)))

export const steers = ({ x, z }: Point) => Math.hypot(x, z) > DEAD

/** The way to run, at full speed. Sideways still goes a little upfield, and only pulling back goes back. */
export function heading({ x, z }: Point): Point {
  const size = Math.hypot(x, z)
  if (size <= DEAD) return { x: 0, z: 1 }
  const up = z / size > -UPFIELD ? Math.max(z / size, UPFIELD) : z / size
  const long = Math.hypot(x / size, up)
  return { x: x / size / long, z: up / long }
}
