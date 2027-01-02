import { COVERAGE, HANDOFF, type Mode, MODES } from "./config"
import { DOUBLE_MOVES, type Receiver, receiverAt } from "./routes"
import type { Point } from "./throw"

// The defense: a call says what each of the five defenders does, and they then
// play it in small steps. They only know what they've had time to see, and they
// can't run or turn faster than a person.

type Job =
  | { kind: "man"; on: number; help?: "over" } // help sits on top of a receiver someone else already covers
  | { kind: "zone"; at: Point; reach: number; deep?: boolean }
  | { kind: "rush" }

export type Family = "man" | "zone" | "blitz"

export interface Defense {
  name: string // shown after the play
  family: Family
  /** Left corner, slot corner, right corner, linebacker, safety. */
  jobs: Job[]
  press: boolean[] // which receivers are met at the line
  skill: number[] // seconds each defender takes to react to a cut
  mode: Mode
  crowded?: boolean // they expect a run, so the linebacker and the safety come up, and wait to be sure it's a pass
  shade?: number // the receiver the safety leans toward, because of what has been working
}

const man = (on: number): Job => ({ kind: "man", on })
const zone = (x: number, z: number, reach: number, deep = false): Job => ({ kind: "zone", at: { x, z }, reach, deep })

interface Call {
  name: string
  family: Family
  jobs: Job[]
}

/** What each call gives up is in the comment. x is for a full-width field, with the slot receiver on the left. */
export const CALLS = {
  // Cuts away from the defender, and outside throws
  man: { name: "Man", family: "man", jobs: [man(0), man(1), man(2), zone(0, 8, 6), zone(0, 21, 13, true)] },
  // The same, with the safety on top of one receiver: the other two
  manHelp: { name: "Man", family: "man", jobs: [man(0), man(1), man(2), zone(0, 8, 6), { kind: "man", on: 0, help: "over" }] },
  // Quick throws, before the blitz gets home
  blitz: { name: "Blitz", family: "blitz", jobs: [man(0), man(1), man(2), { kind: "rush" }, zone(0, 18, 13, true)] },
  // The deep middle, and behind the corners
  cover2: { name: "Cover 2 zone", family: "zone", jobs: [zone(-15, 7, 11), zone(-9, 16, 13, true), zone(15, 7, 11), zone(0, 9, 9), zone(9, 16, 13, true)] },
  // Between the short and deep defenders
  cover3: { name: "Cover 3 zone", family: "zone", jobs: [zone(-15, 13, 10, true), zone(-9, 7, 9), zone(15, 13, 10, true), zone(9, 7, 9), zone(0, 21, 10, true)] },
  // Anything short, since only the linebacker stays there
  cover4: { name: "Cover 4 zone", family: "zone", jobs: [zone(-17, 13, 9, true), zone(-6, 15, 8, true), zone(17, 13, 9, true), zone(0, 7, 10), zone(6, 15, 8, true)] },
  // Cover 2 with the linebacker running deep down the middle: short and over the middle
  tampa2: { name: "Tampa 2 zone", family: "zone", jobs: [zone(-15, 7, 11), zone(-11, 16, 11, true), zone(15, 7, 11), zone(0, 14, 7, true), zone(11, 16, 11, true)] },
  // Cover 4 on the slot receiver's side and Cover 2 on the other: short on the slot side
  cover6: { name: "Cover 6 zone", family: "zone", jobs: [zone(-17, 13, 9, true), zone(-6, 15, 9, true), zone(15, 7, 11), zone(0, 8, 10), zone(10, 17, 12, true)] },
} satisfies Record<string, Call>

export type CallName = keyof typeof CALLS

/** How often each kind is called. */
export const MIX: Record<Family, number> = { man: 0.4, zone: 0.4, blitz: 0.2 }

export const callsIn = (family: Family) => (Object.keys(CALLS) as CallName[]).filter((name) => CALLS[name].family === family)

export const isBlitz = ({ family }: Defense) => family === "blitz"

const STEP = 1 / 30
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

interface Body extends Point {
  vx: number
  vz: number
}

const played = new WeakMap<Defense, Body[][]>()

/** Where they line up. Press or off, and one or two deep, are there to be read before the snap. */
function lineUpDefense(defense: Defense, receivers: Receiver[]): Body[] {
  const spread = receivers[0].spread ?? 1
  return defense.jobs.map((job, i) => {
    let at: Point
    if (job.kind === "rush") at = { x: 1.6, z: 3.2 }
    else if (job.kind === "man" && !job.help) {
      const { x } = receiverAt(receivers[job.on], 0)
      at = { x: x - Math.sign(x) * COVERAGE.inside, z: defense.press[job.on] ? 1.4 : COVERAGE.off }
    } else if (job.kind === "man") at = { x: receiverAt(receivers[job.on], 0).x * 0.55, z: 13 }
    else if (i < 3) at = { x: receiverAt(receivers[i], 0).x, z: job.deep ? 6.5 : 4 }
    else at = { x: job.at.x * spread, z: i === 4 ? 13 : 5 }
    // The slot corner drops back early when there are two deep.
    if (i === 1 && job.kind === "zone" && job.deep) at = { x: job.at.x * spread, z: 12 }
    if (i === 4 && job.kind === "zone" && defense.shade !== undefined) {
      const { x } = receiverAt(receivers[defense.shade], 0)
      // With two deep, he only leans toward his own side.
      if (!job.at.x || job.at.x * x > 0) at.x += (x - at.x) * COVERAGE.shade
    }
    if (defense.crowded && i >= 3 && job.kind !== "rush") at = crowd(at, i)
    return { ...at, vx: 0, vz: 0 }
  })
}

/** Where the linebacker and the safety stand when they expect a run. */
export const crowd = ({ x, z }: Point, i: number): Point => ({ x: x * 0.7, z: z * HANDOFF.crowd[i === 3 ? "linebacker" : "safety"] })

/** Runs toward a spot, matching pace with whatever is there, within what legs can do. */
function run(body: Body, goal: Point, pace: { x: number; z: number }, top: number): Body {
  const { grip, accel } = COVERAGE
  let vx = pace.x + (goal.x - body.x) * grip
  let vz = pace.z + (goal.z - body.z) * grip
  const speed = Math.hypot(vx, vz)
  if (speed > top) {
    vx *= top / speed
    vz *= top / speed
  }
  const change = Math.hypot(vx - body.vx, vz - body.vz)
  const share = change > accel * STEP ? (accel * STEP) / change : 1
  const next = { vx: body.vx + (vx - body.vx) * share, vz: body.vz + (vz - body.vz) * share }
  return { ...next, x: body.x + next.vx * STEP, z: body.z + next.vz * STEP }
}

/** What a defender believes about a receiver: seen a moment ago, and assumed to keep going the same way. */
function believed(receiver: Receiver, now: number, late: number) {
  const seen = receiverAt(receiver, now - late)
  const before = receiverAt(receiver, now - late - 0.1)
  const pace = { x: (seen.x - before.x) / 0.1, z: (seen.z - before.z) / 0.1 }
  return { x: seen.x + pace.x * late, z: seen.z + pace.z * late, pace }
}

function step(defense: Defense, receivers: Receiver[], bodies: Body[], now: number): Body[] {
  const spread = receivers[0].spread ?? 1
  const top = COVERAGE.speed + MODES[defense.mode].speed
  return bodies.map((body, i) => {
    const job = defense.jobs[i]
    if (job.kind === "rush") return run(body, { x: 0.8, z: -3.6 }, { x: 0, z: 0 }, 3.4)

    // They were waiting for a run.
    if (defense.crowded && i >= 3 && now < COVERAGE.bites) return { ...body, vx: 0, vz: 0 }

    if (job.kind === "man") {
      const bite = !job.help && DOUBLE_MOVES.has(receivers[job.on].route) ? COVERAGE.bite : 1
      const them = believed(receivers[job.on], now, defense.skill[i] * bite)
      const { pace } = them
      if (job.help) return run(body, { x: them.x + Math.sign(receivers[job.on].start.x) * 0.9, z: Math.max(them.z + 1.8, 8) }, pace, top)
      const side = Math.sign(receivers[job.on].start.x)
      const cutting = Math.abs(pace.x) > Math.abs(pace.z) * 0.7 || pace.z < 0
      const cushion = body.z - them.z
      // Playing off: give ground slowly until the receiver gets close or cuts.
      if (!cutting && cushion > 2.2 && !defense.press[job.on]) {
        return run(body, { x: them.x - side * COVERAGE.inside, z: body.z }, { x: 0, z: cushion < 4 ? 4 : 1.5 }, top)
      }
      // In step: on the inside hip, a little over the top unless pressing.
      const over = defense.press[job.on] ? -0.3 : 0.7
      return run(body, { x: them.x - side * COVERAGE.inside, z: them.z + (cutting ? 0 : over) }, pace, top)
    }

    // Zone: drop to the spot, then take whoever comes through it.
    const home = { x: job.at.x * spread, z: job.at.z }
    const reach = job.reach * (0.4 + 0.6 * spread)
    let threat: (Point & { pace: Point }) | null = null
    let closest = reach
    receivers.forEach((receiver) => {
      const them = believed(receiver, now, defense.skill[i])
      const soon = { x: them.x + them.pace.x * 0.5, z: them.z + them.pace.z * 0.5 }
      const deepest = job.deep && soon.z > home.z - 6 && Math.abs(soon.x - home.x) < reach
      const distance = deepest ? -soon.z : gap(soon, home) // the deepest one first
      if (distance < closest) {
        closest = distance
        threat = them
      }
    })
    if (!threat) return run(body, home, { x: 0, z: 0 }, top * 0.85)
    const { x, z, pace } = threat as Point & { pace: Point }
    if (job.deep) {
      // Stay deeper than anyone in the zone.
      return run(body, { x: clamp(x, home.x - reach, home.x + reach), z: Math.max(z + COVERAGE.over, home.z - 7) }, { x: pace.x * 0.8, z: Math.max(0, pace.z) }, top)
    }
    // Short zones get between the receiver and the quarterback.
    const goal = { x: x * 0.96, z: z - 0.7 }
    const out = gap(goal, home)
    const pull = out > reach ? reach / out : 1
    return run(body, { x: home.x + (goal.x - home.x) * pull, z: home.z + (goal.z - home.z) * pull }, { x: pace.x * 0.9, z: pace.z * 0.6 }, top)
  })
}

/** Everyone on defense while they cover, t seconds after the snap. The same moment always gives the same spots. */
export function defendersAt(receivers: Receiver[], defense: Defense, t: number): Point[] {
  let steps = played.get(defense)
  if (!steps) {
    steps = [lineUpDefense(defense, receivers)]
    played.set(defense, steps)
  }
  const exact = Math.max(0, t) / STEP
  while (steps.length < exact + 2) steps.push(step(defense, receivers, steps[steps.length - 1], steps.length * STEP))
  const i = Math.floor(exact)
  const share = exact - i
  const [from, to] = [steps[i], steps[i + 1]]
  return from.map((at, n) => ({ x: at.x + (to[n].x - at.x) * share, z: at.z + (to[n].z - at.z) * share }))
}
