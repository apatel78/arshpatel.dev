import { COVERAGE, FIELD, type Mode, MODES, SCRAMBLE } from "./config"
import type { Point } from "./throw"

// The quarterback keeps the ball and runs. Defenders stay with their receivers
// until they notice, then chase; linemen have to get off their blocks first.

interface Body extends Point {
  vx: number
  vz: number
  dazed?: number // seconds left before they can chase or tackle again
  down?: boolean // knocked over
}

export type Move = "juke" | "spin"

export interface Scramble {
  elapsed: number
  tired: number // seconds of running the legs feel, which jukes and spins add to
  qb: Body
  defenders: Body[]
  rushers: Body[]
  blockers: Point[]
  notice: number[] // when each defender starts to chase
  shed: number[] // when each rusher gets off the block
  speed: number // of the defenders
  move: { kind: Move; side: number; left: number } | null
  recharge: number // seconds until the next juke or spin
  end: null | "tackled" | "out" | "score"
}

export interface Start {
  defenders: Point[]
  rushers: Point[]
  blockers: Point[]
  mode: Mode
  loose?: number // a rusher who is already free, or -1
  blitzers?: number[]
  spy?: boolean // they expect it
}

const still = ({ x, z }: Point): Body => ({ x, z, vx: 0, vz: 0 })
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

export function startScramble(from: Point, { defenders, rushers, blockers, mode, loose = -1, blitzers = [], spy = false }: Start): Scramble {
  const { notice, spyNotice, shed } = SCRAMBLE
  return {
    elapsed: 0,
    tired: 0,
    qb: still(from),
    defenders: defenders.map(still),
    rushers: rushers.map(still),
    blockers,
    notice: defenders.map((_, i) => (blitzers.includes(i) ? 0 : (spy ? spyNotice : notice) + MODES[mode].react + i * 0.06)),
    shed: rushers.map((_, i) => (i === loose ? 0 : shed + ((i * 7) % 4) * 0.3)),
    speed: COVERAGE.speed + MODES[mode].speed,
    move: null,
    recharge: 0,
    end: null,
  }
}

/** Speeds up toward a direction, no faster than legs allow. */
function push(body: Body, x: number, z: number, top: number, accel: number, seconds: number): Body {
  const size = Math.max(1, Math.hypot(x, z))
  const change = { x: (x / size) * top - body.vx, z: (z / size) * top - body.vz }
  const share = Math.min(1, (accel * seconds) / (Math.hypot(change.x, change.z) || 1))
  const vx = body.vx + change.x * share
  const vz = body.vz + change.z * share
  return { vx, vz, x: body.x + vx * seconds, z: body.z + vz * seconds }
}

/**
 * A juke or a spin, if one is ready. side is -1 for left and 1 for right; 0 goes away from the closest chaser.
 * A juke fools everyone close, so they keep going the way they were.
 */
export function makeMove(run: Scramble, kind: Move, side: number): Scramble {
  if (run.end || run.recharge > 0) return run
  const { lasts, recharge, tires } = SCRAMBLE[kind]
  const closest = [...run.defenders, ...run.rushers].reduce((best, body) => (gap(body, run.qb) < gap(best, run.qb) ? body : best))
  const move = { kind, side: Math.sign(side) || (closest.x > run.qb.x ? -1 : 1), left: lasts }
  const next = { ...run, move, recharge, tired: run.tired + tires }
  if (kind === "spin") return next
  const { fools, dazed } = SCRAMBLE.juke
  const fool = (starts: number[]) => (body: Body, i: number) => (run.elapsed >= starts[i] && gap(body, run.qb) < fools ? { ...body, dazed } : body)
  return { ...next, defenders: run.defenders.map(fool(run.notice)), rushers: run.rushers.map(fool(run.shed)) }
}

/** Still carried along, but unable to turn or tackle. */
const stumble = (body: Body, seconds: number): Body => {
  const slow = Math.exp(-seconds * (body.down ? 9 : 2.5))
  const dazed = body.dazed! - seconds
  return { x: body.x + body.vx * seconds, z: body.z + body.vz * seconds, vx: body.vx * slow, vz: body.vz * slow, ...(dazed > 0 ? { dazed, down: body.down } : {}) }
}

/** Runs to where the quarterback is going to be. */
function chase(body: Body, qb: Body, top: number, seconds: number) {
  const lead = Math.min(0.8, gap(body, qb) / 9)
  const x = qb.x + qb.vx * lead - body.x
  const z = qb.z + qb.vz * lead - body.z
  const far = Math.hypot(x, z) || 1
  return push(body, x / far, z / far, top, SCRAMBLE.chaseAccel, seconds)
}

/**
 * One moment of the run. steer is the way to go, up to 1 long: x is right and z is downfield.
 * covering is where the defenders would be if they hadn't noticed.
 */
export function stepScramble(run: Scramble, steer: Point, covering: Point[], goal: number, seconds: number): Scramble {
  if (run.end) return run
  const elapsed = run.elapsed + seconds
  const [fresh, spent] = SCRAMBLE.fade
  const tired = run.tired + seconds
  const weary = Math.min(1, Math.max(0, (tired - fresh) / (spent - fresh)))
  const top = SCRAMBLE.speed + (SCRAMBLE.tired - SCRAMBLE.speed) * weary
  const juking = run.move?.kind === "juke"
  const spinning = run.move?.kind === "spin"
  const left = (run.move?.left ?? 0) - seconds
  const move = run.move && left > 0 ? { ...run.move, left } : null
  let qb = push(run.qb, steer.x, steer.z, top * (spinning ? SCRAMBLE.spin.speed : 1), SCRAMBLE.accel, seconds)
  if (juking) qb = { ...qb, vx: run.move!.side * SCRAMBLE.juke.speed, x: run.qb.x + run.move!.side * SCRAMBLE.juke.speed * seconds }
  // Linemen are solid: slide around your own blockers.
  for (const blocker of run.blockers) {
    const distance = gap(qb, blocker)
    if (distance >= SCRAMBLE.body) continue
    const away = distance > 0.01 ? { x: (qb.x - blocker.x) / distance, z: (qb.z - blocker.z) / distance } : { x: 0, z: -1 }
    qb = { ...qb, x: blocker.x + away.x * SCRAMBLE.body, z: blocker.z + away.z * SCRAMBLE.body }
  }
  let defenders = run.defenders.map((body, i) => {
    if (body.dazed) return stumble(body, seconds)
    if (elapsed >= run.notice[i]) return chase(body, qb, run.speed, seconds)
    const to = covering[i]
    return { ...to, vx: (to.x - body.x) / (seconds || 1), vz: (to.z - body.z) / (seconds || 1) }
  })
  let rushers = run.rushers.map((body, i) => (body.dazed ? stumble(body, seconds) : elapsed >= run.shed[i] ? chase(body, qb, SCRAMBLE.lineSpeed, seconds) : body))

  const grabs = (body: Body) => !body.dazed && gap(body, qb) < SCRAMBLE.tackle
  const lineGrabs = (body: Body, i: number) => !body.dazed && gap(body, qb) < (elapsed >= run.shed[i] ? SCRAMBLE.tackle : SCRAMBLE.armTackle)
  if (spinning) {
    const shaken = { dazed: SCRAMBLE.spin.dazed, down: true }
    defenders = defenders.map((body) => (grabs(body) ? { ...body, ...shaken } : body))
    rushers = rushers.map((body, i) => (lineGrabs(body, i) ? { ...body, ...shaken } : body))
  }
  // Anyone knocked over has certainly noticed.
  const notice = run.notice.map((at, i) => (defenders[i].down ? 0 : at))
  const caught = defenders.some(grabs) || rushers.some(lineGrabs)
  const end = qb.z >= goal ? "score" : Math.abs(qb.x) >= FIELD.halfWidth ? "out" : caught ? "tackled" : null
  return { ...run, elapsed, tired, notice, qb, defenders, rushers, move, recharge: Math.max(0, run.recharge - seconds), end }
}

/** Yards gained, where short of the goal line is never a touchdown. */
export const yardsRun = ({ qb, end }: Scramble, goal: number) => (end === "score" ? goal : Math.min(Math.round(qb.z), goal - 1))
