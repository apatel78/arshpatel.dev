import { CATCH, COVERAGE, MODES, PLAYERS, SHORT } from "./config"
import { type Defense, defendersAt } from "./coverage"
import type { Point } from "./throw"

const mix = (from: number, to: number, amount: number) => from + (to - from) * amount
const gapBetween = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

export type RouteName =
  | "slant" | "out" | "go" | "curl" | "post" | "cross" | "corner"
  | "hitch" | "in" | "comeback" | "drag" | "flat" | "wheel" | "out and up" | "slant and go" | "post corner"

/** Points to run through, from where the receiver lines up. Positive x is toward the middle. A curl comes back and stops. */
const ROUTES: Record<RouteName, Point[]> = {
  slant: [{ x: 0, z: 3 }, { x: 16, z: 13 }, { x: 34, z: 18 }],
  out: [{ x: 0, z: 8 }, { x: -7, z: 9 }, { x: -7, z: 60 }],
  go: [{ x: 0, z: 80 }],
  curl: [{ x: 0, z: 13 }, { x: 5, z: 7 }],
  corner: [{ x: 0, z: 7 }, { x: -19, z: 16 }, { x: -19.5, z: 60 }],
  cross: [{ x: 0, z: 4 }, { x: 32, z: 11 }],
  post: [{ x: 0, z: 10 }, { x: 14, z: 38 }, { x: 18, z: 80 }],
  hitch: [{ x: 0, z: 7 }, { x: 1, z: 5 }],
  in: [{ x: 0, z: 10 }, { x: 34, z: 11 }],
  comeback: [{ x: 0, z: 14 }, { x: -5, z: 10 }],
  drag: [{ x: 0, z: 1.5 }, { x: 34, z: 5 }],
  flat: [{ x: -3, z: 2 }, { x: -15, z: 5 }],
  wheel: [{ x: -5, z: 1 }, { x: -9, z: 5 }, { x: -9, z: 60 }],
  "out and up": [{ x: 0, z: 6 }, { x: -4, z: 6.5 }, { x: -5, z: 60 }],
  "slant and go": [{ x: 0, z: 3 }, { x: 5, z: 7 }, { x: 5, z: 60 }],
  "post corner": [{ x: 0, z: 8 }, { x: 4, z: 13 }, { x: -14, z: 24 }, { x: -15, z: 60 }],
}

/** Routes that fake one way first. */
export const DOUBLE_MOVES = new Set<RouteName>(["out and up", "slant and go", "post corner", "wheel"])

export interface Receiver {
  start: Point
  route: RouteName
  spread?: number // 1 is full width, less is closer to the middle
  maxZ?: number // the back of the end zone
  jam?: number // seconds lost to a defender at the line
}

export type Depth = "short" | "medium" | "deep"

export interface Play {
  name: string
  depth: Depth // how far most of it goes
  slot: "left" | "right" // which side the middle receiver lines up on
  routes: [RouteName, RouteName, RouteName] // left, slot, right
}

const play = (name: string, depth: Depth, slot: Play["slot"], ...routes: Play["routes"]): Play => ({ name, depth, slot, routes })

export const PLAYS = [
  play("Quick slants", "short", "left", "slant", "out", "slant"),
  play("Go deep", "deep", "left", "go", "cross", "go"),
  play("Post and curl", "medium", "left", "post", "out", "curl"),
  play("Outs", "medium", "left", "out", "slant", "go"),
  play("Smash", "medium", "left", "curl", "corner", "slant"),
  play("Mesh", "short", "left", "cross", "curl", "post"),
  play("Flood right", "medium", "right", "cross", "out", "go"),
  play("Levels", "short", "right", "in", "drag", "comeback"),
  play("Dagger", "deep", "right", "drag", "out and up", "in"),
  play("Wheel", "medium", "left", "slant", "wheel", "in"),
  play("Stick", "short", "right", "slant", "hitch", "go"),
  play("Slant and go", "deep", "left", "slant and go", "flat", "curl"),
  play("Scissors", "deep", "right", "curl", "wheel", "post"),
  play("Deep cross", "deep", "right", "go", "cross", "comeback"),
  play("Hitches", "short", "left", "hitch", "go", "hitch"),
  play("Out and up", "deep", "right", "in", "flat", "out and up"),
  play("Double post", "deep", "left", "post", "post", "drag"),
  play("Post corner", "medium", "right", "slant", "post corner", "hitch"),
  play("Drive", "short", "left", "in", "drag", "post"),
  play("Comebacks", "medium", "right", "comeback", "cross", "comeback"),
  play("Corner strike", "medium", "left", "hitch", "corner", "post"),
  play("Slant flat", "short", "left", "slant", "flat", "slant"),
]

/** Whether a play's number is for the flipped version. Those come after all the others, in the same order. */
const isFlipped = (play: number) => Math.floor(play / PLAYS.length) % 2 === 1

/** The number of the same play, the other way around. */
export const flipPlay = (play: number) => (play % PLAYS.length) + (isFlipped(play) ? 0 : PLAYS.length)

/** A play by its number. */
export function playOf(play: number): Play {
  const drawn = PLAYS[play % PLAYS.length]
  if (!isFlipped(play)) return drawn
  const [left, slot, right] = drawn.routes
  const name = drawn.name.replace(/left|right/, (side) => (side === "left" ? "right" : "left"))
  return { ...drawn, name, slot: drawn.slot === "left" ? "right" : "left", routes: [right, slot, left] }
}

/** Names a throw the same way on a play and on its flipped version. */
export const throwOf = (play: number, receiver: number) => `${play % PLAYS.length} ${isFlipped(play) ? 2 - receiver : receiver}`

/** Where the receivers line up, from left to right. */
export const startsOf = ({ slot }: Play) => [-18, slot === "left" ? -7 : 7, 18]

/** A play and the defense called against it. */
export interface Plan {
  receivers: Receiver[]
  defense: Defense
}

/** Where a receiver is t seconds after the snap. At the back of the end zone they turn and run along it. */
export function receiverAt(receiver: Receiver, t: number): Point {
  const at = alongRoute(receiver, t)
  const past = at.z - (receiver.maxZ ?? Infinity)
  if (past <= 0) return at
  const inward = receiver.start.x < 0 ? 1 : -1
  return { x: at.x + inward * Math.min(past, Math.abs(at.x) + 6), z: at.z - past }
}

/** Seconds spent running. A press at the line holds the receiver up at first. */
const running = (t: number, jam: number) => Math.max(0, t) - jam * Math.min(1, Math.max(0, t) / (jam * 2 || 1))

function alongRoute({ start: lineup, route, spread = 1, jam = 0 }: Receiver, t: number): Point {
  const start = { x: lineup.x * spread, z: lineup.z }
  const side = start.x < 0 ? 1 : -1
  let left = running(t, jam) * PLAYERS.receiverSpeed
  let at = start
  for (const step of ROUTES[route]) {
    const next = { x: start.x + step.x * side * spread, z: start.z + step.z }
    const length = gapBetween(next, at)
    if (left < length) {
      const share = left / length
      return { x: at.x + (next.x - at.x) * share, z: at.z + (next.z - at.z) * share }
    }
    left -= length
    at = next
  }
  return at
}

/** A pass on its way to one receiver. */
export interface Flight {
  receiver: number
  thrownAt: number
  time: number // in the air
  target: Point
  readTime: number // before the defense reacts
  short: number // 0 to 1, how badly it's underthrown
}

/** Everyone's position a while after the throw. */
export const playersOnPass = (plan: Plan, flight: Flight, elapsed: number) => ({
  receivers: plan.receivers.map((receiver, i) =>
    i === flight.receiver
      ? receiverOnPass(receiver, flight.thrownAt, elapsed, flight.time, flight.target, flight.short)
      : receiverAt(receiver, flight.thrownAt + elapsed),
  ),
  defenders: defendersOnPass(plan, flight, elapsed),
})

/** Defenders read the pass, then run straight at the ball. */
export function defendersOnPass({ receivers, defense }: Plan, { receiver, thrownAt, readTime, target, short }: Flight, elapsed: number): Point[] {
  // Whoever covers the receiver sees a short one sooner.
  const soon = mix(readTime, Math.min(readTime, SHORT.readTime), short)
  const usual = defendersAt(receivers, defense, thrownAt + Math.min(elapsed, readTime))
  const early = short ? defendersAt(receivers, defense, thrownAt + Math.min(elapsed, soon)) : usual
  return usual.map((spot, i) => {
    const [from, read, hurry] = i === receiver ? [early[i], soon, short] : [spot, readTime, 0]
    if (elapsed <= read) return from
    const distance = gapBetween(from, target)
    const run = (elapsed - read) * mix(COVERAGE.ballSpeed + MODES[defense.mode].ballSpeed, SHORT.closeSpeed, hurry)
    const share = run >= distance ? 1 : run / distance
    return { x: mix(from.x, target.x, share), z: mix(from.z, target.z, share) }
  })
}

/**
 * Where the receiver is while the ball is in the air. They bend their route
 * toward the landing spot, as far as they can get before it comes down. They
 * can't get as far when they have to come back for a short one.
 */
function receiverOnPass(receiver: Receiver, thrownAt: number, elapsed: number, time: number, target: Point, short: number): Point {
  const end = receiverAt(receiver, thrownAt + time)
  const distance = gapBetween(end, target)
  const reach = Math.min(CATCH.maxAdjust, time * CATCH.adjustSpeed) * mix(1, SHORT.adjust, short)
  const share = (distance > reach ? reach / distance : 1) * Math.min(1, elapsed / time)
  const at = receiverAt(receiver, thrownAt + Math.min(elapsed, time))
  return { x: at.x + (target.x - end.x) * share, z: at.z + (target.z - end.z) * share }
}
