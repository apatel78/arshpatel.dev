import { BREAKAWAY, FIELD, READ } from "./config"
import type { Point } from "./throw"

// Someone runs with the ball. Defenders stay with whoever they were covering
// until they notice, then chase; linemen have to get off their blocks first.
// Downfield, teammates look for someone to block.

/** How a runner and the people after them move. In config.ts, SCRAMBLE is the quarterback's and CATCH_RUN is a receiver's. */
export interface CarryStyle {
  speed: number
  tired: number // the speed it fades to
  fade: number[] // seconds into the run when that starts and ends
  accel: number
  chaseAccel: number // for everyone chasing
  brake?: number // for anyone who hasn't noticed and has nobody to cover
  chaseTired?: { speed: number; fade: number[] } // what chasers fade to on a long run, and when
  lineSpeed: number // of the rushers, once they're off their blocks
  body: number // how close you can get to a blocker
  tackle: number // yards
  armTackle: number // by a rusher who is still blocked
  juke: { lasts: number; speed: number; forward?: number; fools: number; dazed: number; recharge: number; tires: number }
  spin: { lasts: number; speed: number; reach?: number; dazed: number; recharge: number; tires: number }
  slide?: number // yards a second a runner slides along a lineman, toward the open gap
  falls?: number // seconds of running they still gain while going down
  lunge?: number // and how many count only when they carry the runner over the goal line
  grace?: { lasts: number; room: number; shoved: number } // seconds at the start when nobody can tackle, how far off the runner keeps them, and how long the ones held off stumble afterwards
  cut?: { near: number; sharp: number; dazed: number; recharge: number; burst: number; lasts: number } // a sudden turn makes one defender ahead, this near and coming in, miss a step, and the runner is this many times faster for a moment
  whiff?: { near: number; behind: number; early: number; soon: number; recharge: number; lasts: number; speed: number } // a move with nobody that near, or behind that near: how many times longer the next one takes, or only soon times when someone is within early yards, and how long and how much it slows the runner
  pursuit?: Pursuit // without it, chasers only guess a little way ahead
  block?: Blocking // for teammates who are free to block
}

/** Chasers run to where they'd meet the runner. The deepest one stays deeper, in case the others miss. */
interface Pursuit {
  lead: number // seconds ahead they can guess, at most
  deep: number // yards deeper the last one plays
  close: number // and how near the runner is when he stops doing that
  late: number // seconds it takes them to believe a change of direction, so a cut can beat them
  slip: number // the share of their speed a hard cut costs anyone not behind the runner, until they believe it
  flank: number // yards to the side they stay while they catch up from behind
  dive: number // yards they can tackle from, once they're beside or behind the runner
}

interface Blocking {
  speed: number
  sees: number // yards away they'll go for someone
  lasts: number // seconds a block holds
  drive: number // how fast a held defender still gets through
  room: number // yards kept between two bodies
}

export interface Body extends Point {
  vx: number
  vz: number
  dazed?: number // seconds left before they can chase or tackle again
  down?: boolean // knocked over
}

/** Someone blocking. A lineman stays put; anyone free goes looking for one defender, once. */
export interface Blocker extends Body {
  free: boolean
  on: number // the defender they're going for or holding, or -1
  left: number // seconds left holding
  done: boolean
}

/** A spot, and a speed for anyone already moving. */
export type Mover = Point & { vx?: number; vz?: number }

export type Move = "juke" | "spin"

export interface Carry {
  style: CarryStyle
  elapsed: number
  tired: number // seconds of running the legs feel, which jukes and spins add to
  runner: Body
  seen: { vx: number; vz: number } // how fast chasers think the runner is going
  defenders: Body[]
  rushers: Body[]
  blockers: Blocker[]
  notice: number[] // when each defender starts to chase
  shed: number[] // when each rusher gets off the block
  speed: number // of the defenders
  move: { kind: Move; side: number; left: number; failed: boolean } | null
  moves: number // jukes and spins so far
  reader: number // who saw through the last one and is about to make the tackle, or -1. Rushers count on from the defenders
  recharge: number // seconds until the next juke or spin
  wait: number // and how long that was at first, so a bar can show it
  cutIn: number // seconds until a sharp turn can fool someone again
  slowed: number // seconds left of having wasted a move
  early: boolean // whether that was only pressed too soon, with someone on the way
  burst: number // and of the speed from a sharp turn that worked
  clear: number // seconds with nobody left to beat
  end: null | "tackled" | "out" | "score"
}

export interface CarryStart {
  runner: Mover
  defenders: Mover[]
  rushers: Mover[]
  blockers: (Mover & { free?: boolean })[]
  notice: number[]
  shed: number[]
  speed: number
  recharge?: number
}

const AFTER_MOVE = 1.2 // seconds after a juke or a spin before a sharp turn can fool someone, so a juke doesn't count as both

const bodyOf = ({ x, z, vx = 0, vz = 0 }: Mover): Body => ({ x, z, vx, vz })
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

export function startCarry(style: CarryStyle, { runner, defenders, rushers, blockers, notice, shed, speed, recharge = 0 }: CarryStart): Carry {
  return {
    style,
    elapsed: 0,
    tired: 0,
    runner: bodyOf(runner),
    seen: { vx: runner.vx ?? 0, vz: runner.vz ?? 0 },
    defenders: defenders.map(bodyOf),
    rushers: rushers.map(bodyOf),
    blockers: blockers.map((body) => ({ ...bodyOf(body), free: body.free ?? false, on: -1, left: 0, done: false })),
    notice,
    shed,
    speed,
    move: null,
    moves: 0,
    reader: -1,
    recharge,
    wait: recharge,
    cutIn: 0,
    slowed: 0,
    early: false,
    burst: 0,
    clear: 0,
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
 * A juke fools everyone close, so they keep going the way they were. One that fails fools nobody, and the closest one makes the tackle.
 */
export function makeMove(run: Carry, kind: Move, side: number, unlucky = false): Carry {
  if (run.end || run.recharge > 0) return run
  const { lasts, recharge, tires } = run.style[kind]
  const closest = [...run.defenders, ...run.rushers].reduce((best, body) => (gap(body, run.runner) < gap(best, run.runner) ? body : best))
  const { whiff } = run.style
  // The view is from behind, so someone chasing looks closer than they are.
  const wasted = whiff && ![...run.defenders, ...run.rushers].some((body) => !body.down && gap(body, run.runner) <= (body.z < run.runner.z ? whiff.behind : whiff.near))
  // With nobody there to beat, it's wasted instead.
  const failed = unlucky && !wasted
  const move = { kind, side: Math.sign(side) || (closest.x > run.runner.x ? -1 : 1), left: lasts, failed }
  const early = Boolean(wasted && [...run.defenders, ...run.rushers].some((body) => !body.down && gap(body, run.runner) <= whiff.early))
  const wait = recharge * (wasted ? (early ? whiff.soon : whiff.recharge) : 1)
  const next = { ...run, move, moves: run.moves + 1, reader: failed ? readerOf(run) : -1, recharge: wait, wait, early, slowed: wasted ? lasts + whiff.lasts : 0, tired: run.tired + tires, cutIn: Math.max(run.cutIn, AFTER_MOVE) }
  if (kind === "spin" || failed) return next
  const { fools, dazed } = run.style.juke
  const fool = (starts: number[]) => (body: Body, i: number) => (run.elapsed >= starts[i] && gap(body, run.runner) < fools ? { ...body, dazed: whiff ? Math.max(dazed, body.dazed ?? 0) : dazed } : body)
  return { ...next, defenders: run.defenders.map(fool(run.notice)), rushers: run.rushers.map(fool(run.shed)) }
}

/** The closest one who could make the tackle: on their feet, and not blocked. */
function readerOf({ runner, defenders, rushers, blockers, shed, elapsed }: Carry) {
  const free = (body: Body, i: number) => !body.dazed && (i < defenders.length ? !blockers.some((blocker) => holding(blocker) && blocker.on === i) : elapsed >= shed[i - defenders.length])
  return [...defenders, ...rushers].reduce((best, body, i, all) => {
    const away = gap(body, runner)
    return free(body, i) && away < READ.near && (best < 0 || away < gap(all[best], runner)) ? i : best
  }, -1)
}

/** Goes wherever the runner does, up to arm's length. */
function stayWith(body: Body, runner: Body, seconds: number): Body {
  const away = gap(body, runner) || 0.01
  const share = Math.min(Math.max(0, away - 0.7), READ.speed * seconds) / away
  return { x: body.x + (runner.x - body.x) * share, z: body.z + (runner.z - body.z) * share, vx: runner.vx, vz: runner.vz }
}

/** Still carried along, but unable to turn or tackle. */
const stumble = (body: Body, seconds: number): Body => {
  const slow = Math.exp(-seconds * (body.down ? 9 : 2.5))
  const dazed = body.dazed! - seconds
  return { x: body.x + body.vx * seconds, z: body.z + body.vz * seconds, vx: body.vx * slow, vz: body.vz * slow, ...(dazed > 0 ? { dazed, down: body.down } : {}) }
}

/** Runs to where the runner is going to be. */
function chase(body: Body, runner: Body, top: number, accel: number, seconds: number) {
  const lead = Math.min(0.8, gap(body, runner) / 9)
  const x = runner.x + runner.vx * lead - body.x
  const z = runner.z + runner.vz * lead - body.z
  const far = Math.hypot(x, z) || 1
  return push(body, x / far, z / far, top, accel, seconds)
}

/** Where a chaser who thinks ahead runs to: where they'd meet if the runner kept going the way it looks. */
function meet(body: Body, runner: Body, top: number, { lead, deep, close, flank }: Pursuit, last: boolean): Point {
  let to: Point = runner
  for (let i = 0; i < 3; i++) {
    const time = Math.min(lead, gap(body, to) / top)
    to = { x: runner.x + runner.vx * time, z: runner.z + runner.vz * time }
  }
  // Someone right behind goes around to one side and tackles from there.
  const side = body.x - runner.x
  if (body.z < runner.z - 0.5 && Math.abs(side) < flank && gap(body, runner) < 5) return { x: runner.x + (side < 0 ? -flank : flank) + runner.vx * 0.2, z: runner.z + runner.vz * 0.3 }
  const early = last ? Math.min(1, Math.max(0, gap(body, runner) / close - 1)) : 0
  return { x: to.x, z: to.z + deep * early }
}

/** Runs to a spot, around any teammate of the runner in the way who isn't holding them. */
function runTo(body: Body, to: Point, others: Point[], top: number, accel: number, seconds: number) {
  const far = Math.hypot(to.x - body.x, to.z - body.z) || 1
  let x = (to.x - body.x) / far
  let z = (to.z - body.z) / far
  for (const other of others) {
    const near = gap(body, other)
    const side = (other.x - body.x) * z - (other.z - body.z) * x // which side of the way they're on
    if (near > 1.4 || near > far || (other.x - body.x) * x + (other.z - body.z) * z < near * 0.5) continue
    const turn = side > 0 ? 1.2 : -1.2
    ;[x, z] = [x * Math.cos(turn) - z * Math.sin(turn), x * Math.sin(turn) + z * Math.cos(turn)]
    break
  }
  return push(body, x, z, top, accel, seconds)
}

/** Whether a blocker is on the runner's side of a defender, or beside them. A block from behind doesn't count. */
const inFront = (blocker: Point, defender: Point, runner: Point) =>
  (blocker.x - defender.x) * (runner.x - defender.x) + (blocker.z - defender.z) * (runner.z - defender.z) >= -0.1 * gap(blocker, defender) * gap(runner, defender)

const holding = (blocker: Blocker) => blocker.on >= 0 && blocker.left > 0

/** One moment for the teammates: each takes the nearest defender to them ahead of the runner that nobody has, gets in the way, and holds him briefly. */
function block(blockers: Blocker[], defenders: Body[], runner: Body, { speed, sees, lasts, room }: Blocking, accel: number, seconds: number): Blocker[] {
  const taken = new Set(blockers.filter(holding).map(({ on }) => on))
  return blockers.map((body) => {
    if (!body.free) return { ...body, x: body.x + body.vx * seconds, z: body.z + body.vz * seconds }
    const jog = () => push(body, 0, body.z < runner.z + 5 ? 1 : 0, speed * 0.8, accel, seconds)
    if (body.done) return { ...body, ...push(body, 0, 0, speed, accel, seconds) }
    // The spot to block from, between the defender and the runner
    const spotFor = (defender: Body) => {
      const far = gap(defender, runner) || 1
      return { x: defender.x + ((runner.x - defender.x) / far) * room, z: defender.z + ((runner.z - defender.z) / far) * room }
    }
    if (holding(body)) {
      const defender = defenders[body.on]
      const left = body.left - seconds
      if (left <= 0 || defender.dazed || !inFront(body, defender, runner)) return { ...body, on: -1, left: 0, done: true }
      const spot = spotFor(defender)
      return { ...body, left, ...push(body, (spot.x - body.x) * 5, (spot.z - body.z) * 5, 3, accel, seconds) }
    }
    const choices = defenders
      .map((defender, i) => ({ defender, i }))
      .filter(({ defender, i }) => !taken.has(i) && !defender.dazed && defender.z > runner.z && gap(body, defender) < sees && inFront(body, defender, runner))
      .sort((a, b) => gap(a.defender, body) - gap(b.defender, body))
    if (!choices.length) return { ...body, on: -1, ...jog() }
    const { defender, i } = choices[0]
    taken.add(i)
    if (gap(body, defender) < room + 0.2) return { ...body, on: i, left: lasts }
    const later = Math.min(0.6, gap(body, defender) / speed)
    const spot = spotFor({ ...defender, x: defender.x + defender.vx * later, z: defender.z + defender.vz * later })
    const far = Math.hypot(spot.x - body.x, spot.z - body.z) || 1
    return { ...body, on: i, ...push(body, (spot.x - body.x) / far, (spot.z - body.z) / far, speed, accel, seconds) }
  })
}

/** Moves a body away from others who are too close, gently, so nobody jumps. */
function apart<T extends Body>(body: T, others: Point[], room: number, seconds: number): T {
  let { x, z } = body
  for (const other of others) {
    const distance = Math.hypot(x - other.x, z - other.z)
    if (distance >= room) continue
    const step = Math.min((room - distance) / 2, 5 * seconds)
    // Exactly on top of each other, they step off to either side.
    const away = distance > 0.01 ? { x: (x - other.x) / distance, z: (z - other.z) / distance } : { x: body.vx >= 0 ? 1 : -1, z: 0 }
    x += away.x * step
    z += away.z * step
  }
  return { ...body, x, z }
}

/**
 * One moment of the run. steer is the way to go, up to 1 long: x is right and z is downfield.
 * line is where the linemen push each other to on a handoff, for as long as they're locked up. Then they're in the defenders' way too.
 * covering is where the defenders would be if they hadn't noticed. With nobody to cover, they slow down until they do.
 */
export function stepCarry(run: Carry, steer: Point, covering: Point[], goal: number, seconds: number, line?: { blockers: Point[]; rushers: Point[]; gap: number }): Carry {
  if (run.end) return run
  const { style } = run
  const elapsed = run.elapsed + seconds
  const [fresh, spent] = style.fade
  const tired = run.tired + seconds
  const weary = Math.min(1, Math.max(0, (tired - fresh) / (spent - fresh)))
  const top = (style.speed + (style.tired - style.speed) * weary) * (run.slowed > 0 ? style.whiff!.speed : run.burst > 0 ? style.cut!.burst : 1)
  const { speed: spentSpeed, fade } = style.chaseTired ?? { speed: run.speed, fade: [0, 1] }
  const chaseTop = run.speed + (spentSpeed - run.speed) * Math.min(1, Math.max(0, (elapsed - fade[0]) / (fade[1] - fade[0])))
  const juking = run.move?.kind === "juke"
  const spinning = run.move?.kind === "spin"
  const sidestep = juking ? run.move!.side * style.juke.speed : 0
  const left = (run.move?.left ?? 0) - seconds
  const move = run.move && left > 0 ? { ...run.move, left } : null
  let runner = push(run.runner, steer.x, steer.z, top * (spinning ? style.spin.speed : 1), style.accel, seconds)
  if (juking && style.juke.forward) runner = { ...runner, z: run.runner.z + runner.vz * style.juke.forward * seconds }
  if (juking) runner = { ...runner, vx: sidestep, x: run.runner.x + sidestep * seconds }
  let blockers = style.block
    ? block(run.blockers, run.defenders, runner, style.block, style.chaseAccel, seconds)
    : run.blockers.map((body) => ({ ...body, x: body.x + body.vx * seconds, z: body.z + body.vz * seconds }))
  let still = -1
  if (line) blockers = blockers.map((body) => (body.free ? body : { ...body, ...line.blockers[++still] }))
  // Anyone blocking is solid: slide around them. The others get out of the way.
  for (const blocker of blockers) {
    if (blocker.free && !holding(blocker)) continue
    const distance = gap(runner, blocker)
    if (distance >= style.body) continue
    const away = distance > 0.01 ? { x: (runner.x - blocker.x) / distance, z: (runner.z - blocker.z) / distance } : { x: 0, z: -1 }
    runner = { ...runner, x: blocker.x + away.x * style.body, z: blocker.z + away.z * style.body }
    if (line && style.slide && steer.z > 0.5) runner.x += Math.max(-1, Math.min(1, line.gap - runner.x)) * style.slide * seconds
  }
  const believe = 1 - Math.exp(-seconds / (style.pursuit?.late || 0.001))
  const seen = { vx: run.seen.vx + (runner.vx - run.seen.vx) * believe, vz: run.seen.vz + (runner.vz - run.seen.vz) * believe }
  // A runner who just cut has left everyone going the wrong way.
  const fooled = Math.min(1, Math.hypot(runner.vx - seen.vx, runner.vz - seen.vz) / style.speed)
  const slipped = chaseTop * (1 - (style.pursuit?.slip ?? 0) * fooled)
  const held = run.defenders.map((_, i) => blockers.some((blocker) => holding(blocker) && blocker.on === i))
  const inTheWay = blockers.filter((blocker) => (blocker.free ? !holding(blocker) : line))
  // The deepest defender still ahead of the runner
  const last = run.defenders.reduce((best, { z, dazed }, i) => (!dazed && !held[i] && z > runner.z && (best < 0 || z > run.defenders[best].z) ? i : best), -1)
  let defenders = run.defenders.map((body, i) => {
    if (body.dazed) return stumble(body, seconds)
    if (held[i]) return push(body, (runner.x - body.x) * 9, (runner.z - body.z) * 9, style.block!.drive, style.chaseAccel, seconds)
    if (elapsed >= run.notice[i]) {
      if (!style.pursuit) return chase(body, runner, run.speed, style.chaseAccel, seconds)
      const pursuitTop = body.z < runner.z - 0.5 ? chaseTop : slipped
      return runTo(body, meet(body, { ...runner, ...seen }, pursuitTop, style.pursuit, i === last), inTheWay, pursuitTop, style.chaseAccel, seconds)
    }
    const to = covering[i]
    if (!to) return push(body, 0, 0, 0, style.brake ?? 0, seconds)
    // On a handoff someone may already be blocking them, so they run back to their spot.
    if (line) return push(body, (to.x - body.x) * 0.8, (to.z - body.z) * 0.8, run.speed, style.chaseAccel, seconds)
    return { ...to, vx: (to.x - body.x) / (seconds || 1), vz: (to.z - body.z) / (seconds || 1) }
  })
  let rushers = run.rushers.map((body, i) => (body.dazed ? stumble(body, seconds) : elapsed >= run.shed[i] ? chase(body, runner, style.lineSpeed, style.chaseAccel, seconds) : { ...body, ...line?.rushers[i] }))
  const stay = (from: number) => (body: Body, i: number) => (i + from === run.reader ? stayWith((from ? run.rushers : run.defenders)[i], runner, seconds) : body)
  if (style.block) {
    const { room } = style.block
    const spots = defenders
    defenders = defenders.map((body, i) => apart(body, [...spots.filter((_, n) => n !== i), ...blockers.filter(({ free }) => free || line)], room, seconds))
    blockers = blockers.map((body, i) => (body.free ? apart(body, [...spots, ...blockers.filter((_, n) => n !== i), ...(holding(body) ? [] : [runner])], room, seconds) : body))
  }
  defenders = defenders.map(stay(0))
  rushers = rushers.map(stay(defenders.length))
  const safe = style.grace !== undefined && run.elapsed < style.grace.lasts // through the moment it ends, however long that moment is
  if (safe) {
    // Keeps everyone at arm's length
    const { room } = style.grace!
    const fend = (body: Body) => {
      const distance = gap(body, runner) || 0.01
      if (distance >= room) return body
      return { ...body, x: runner.x + ((body.x - runner.x) / distance) * room, z: runner.z + ((body.z - runner.z) / distance) * room }
    }
    defenders = defenders.map(fend)
    rushers = rushers.map(fend)
    // As it ends, the ones being held off are shoved back a step, so nobody tackles that instant.
    if (elapsed >= style.grace!.lasts) {
      const shove = (body: Body, i: number) => {
        const far = gap(body, runner)
        if (body.dazed || far > room + 0.25) return body
        const back = (at: number, from: number) => ((at - from) / far) * 2
        return { ...body, vx: runner.vx * 0.7 + back(body.x, runner.x), vz: runner.vz * 0.7 + back(body.z, runner.z), dazed: style.grace!.shoved + (i % 3) * 0.05 }
      }
      defenders = defenders.map(shove)
      rushers = rushers.map(shove)
    }
  }

  // A sharp turn makes the closest one coming in miss a step
  let cutIn = Math.max(0, run.cutIn - seconds)
  let burst = Math.max(0, run.burst - seconds)
  if (style.cut && !safe && !cutIn && !run.move && Math.abs(runner.vx - seen.vx) > style.cut.sharp) {
    const { near, dazed, recharge } = style.cut
    const coming = ({ x, z, vx, vz }: Body) => (runner.x - x) * vx + (runner.z - z) * vz > 0
    const fooledOne = defenders.reduce((best, body, i) => {
      const away = gap(body, runner)
      if (body.dazed || held[i] || body.z < runner.z || away > near || !coming(body)) return best
      return best < 0 || away < gap(defenders[best], runner) ? i : best
    }, -1)
    if (fooledOne >= 0) {
      defenders = defenders.map((body, i) => (i === fooledOne ? { ...body, dazed } : body))
      cutIn = recharge
      burst = style.cut.lasts
    }
  }

  const reach = (body: Body) => (style.pursuit && body.z < runner.z ? style.pursuit.dive : style.tackle)
  const grabs = (body: Body, i: number) => !safe && !body.dazed && gap(body, runner) < (held[i] ? style.armTackle : reach(body))
  const lineGrabs = (body: Body, i: number) => !safe && !body.dazed && gap(body, runner) < (elapsed >= run.shed[i] ? style.tackle : style.armTackle)
  if (spinning && !run.move!.failed) {
    const shaken = { dazed: style.spin.dazed, down: true }
    const near = (body: Body) => !safe && !body.dazed && gap(body, runner) < (style.spin.reach ?? 0)
    defenders = defenders.map((body, i) => (grabs(body, i) || near(body) ? { ...body, ...shaken } : body))
    rushers = rushers.map((body, i) => (lineGrabs(body, i) ? { ...body, ...shaken } : body))
  }
  // A spin that knocks someone over wasn't wasted after all.
  const paidOff = spinning && [...defenders, ...rushers].some((body, i) => body.down && !(i < defenders.length ? run.defenders[i] : run.rushers[i - defenders.length]).down)
  // Anyone knocked over has certainly noticed.
  const notice = run.notice.map((at, i) => (defenders[i].down ? 0 : at))
  // A move always finishes before anyone makes the tackle, so pressing it is never for nothing.
  const caught = !move && (defenders.some(grabs) || rushers.some(lineGrabs))
  const out = Math.abs(runner.x) >= FIELD.halfWidth || runner.z <= goal - FIELD.length - FIELD.endZone // or out the back of our own end zone
  // Going down over the goal line counts.
  const end = runner.z + (caught ? Math.max(0, runner.vz) * (style.falls ?? style.lunge ?? 0) : 0) >= goal ? "score" : out ? "out" : caught ? "tackled" : null
  // Everyone still on their feet is behind, or too far to the side to matter.
  const ahead = [...defenders, ...rushers].some((body) => !body.dazed && body.z > runner.z - 0.5)
  const clear = ahead || runner.z < BREAKAWAY.from ? 0 : run.clear + seconds
  return { ...run, clear, elapsed, tired, notice, runner, seen, defenders, rushers, blockers, move, recharge: Math.max(0, run.recharge - seconds), cutIn, slowed: paidOff ? 0 : Math.max(0, run.slowed - seconds), burst, end }
}

/** Who made the tackle: whoever is closest and on their feet. */
export function tacklerOf({ runner, end, defenders, rushers }: Carry): Body | null {
  if (end !== "tackled") return null
  const away = (body: Body) => (body.dazed ? 99 : gap(body, runner))
  return [...defenders, ...rushers].reduce((best, body) => (away(body) < away(best) ? body : best))
}

/** Whether the tackle came from behind, where the runner couldn't see it. */
export const fromBehind = (run: Carry) => (tacklerOf(run)?.z ?? Infinity) < run.runner.z - 0.3

/** How many times faster a run goes by once nobody is left to beat. */
export function breakawayOf({ clear, end }: Carry) {
  const { after, full, times } = BREAKAWAY
  return end ? 1 : 1 + (times - 1) * Math.min(1, Math.max(0, (clear - after) / (full - after)))
}

/** How ready the next juke or spin is, from 0 to 1. At 1 it always works. */
export const readyFor = ({ recharge, wait }: Carry) => (recharge > 0 ? 1 - recharge / wait : 1)

/** Yards to a spot, where short of the goal line is never a touchdown. */
export const yardsTo = (z: number, goal: number) => (z >= goal ? goal : Math.min(Math.round(z), goal - 1))

/** Yards gained on a run. */
export const yardsRun = ({ runner, end, style }: Carry, goal: number) =>
  end === "score" ? goal : yardsTo(Math.min(runner.z + (end === "tackled" ? Math.max(0, runner.vz) * (style.falls ?? 0) : 0), goal - 1), goal)
