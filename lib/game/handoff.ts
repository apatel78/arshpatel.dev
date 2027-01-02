import { type Carry, type Mover, startCarry } from "./carry"
import { BACK, COVERAGE, HANDOFF, MODES, RUNS } from "./config"
import { crowd, type Defense, defendersAt } from "./coverage"
import { AGAINST, pocketAt } from "./pocket"
import { dice } from "./rng"
import type { Plan } from "./routes"
import type { Point } from "./throw"

// A handoff to the running back. The line opens one gap, and the defense has a say in which:
// usually the one that was called, sometimes the one next to it. Nobody can go through the others.

export type RunKind = keyof typeof RUNS
const KINDS = Object.keys(RUNS) as RunKind[]

/** What the player sees before the snap. */
export interface RunCall {
  kind: RunKind
  side: -1 | 1 // left or right
  gap: number // the one it's meant for, counted from the left: 0 is outside the left tackle, 5 outside the right
}

export interface Handoff extends RunCall {
  open: number // the gap that really opens
  stacked: boolean // they expect a run, and crowd the line
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share
const clamp = (share: number) => Math.min(1, Math.max(0, share))
const ease = (share: number) => share * share * (3 - 2 * share)

/** The run dealt for a play. Every kind comes up once before any comes back, to either side. */
export function runAt(seed: number, count: number): RunCall {
  const roll = dice(seed * 23 + Math.floor(count / KINDS.length))
  const order = KINDS.map((kind) => ({ kind, at: roll() })).sort((a, b) => a.at - b.at)
  const { kind } = order[count % KINDS.length]
  const own = dice(seed * 29 + count)
  const side = own() < 0.5 ? -1 : 1
  const { gaps } = RUNS[kind]
  const out = gaps[Math.floor(own() * gaps.length)]
  return { kind, side, gap: side < 0 ? 3 - out : 2 + out }
}

/** The same run to the other side. */
export const flipRun = ({ kind, side, gap }: RunCall): RunCall => ({ kind, side: side < 0 ? 1 : -1, gap: 5 - gap })

/** How much a narrow screen squeezes the line. */
const squeezeOf = ({ receivers }: Plan) => 0.4 + (receivers[0].spread ?? 1) * 0.6

/** The middle of a gap before anyone moves. */
export const gapAt = (gap: number, squeeze: number) => [-5.4, -2.7, -0.9, 0.9, 2.7, 5.4][gap] * squeeze

/** Decides which gap opens. A linebacker standing in front of the called one makes it less likely, and so does a crowded line. */
export function planRun(call: RunCall, plan: Plan, seed: number, stacked: boolean): Handoff {
  const roll = dice(seed * 41 + 7)
  const linebacker = defendersAt(plan.receivers, plan.defense, 0)[3]
  // Expecting a run, someone is always there to fill it.
  const met = stacked || Math.abs(linebacker.x - gapAt(call.gap, squeezeOf(plan))) < 1.6
  const works = roll() < (met ? HANDOFF.opens.met : HANDOFF.opens.clear) + (RUNS[call.kind].opens ?? 0) - MODES[plan.defense.mode].runs.opens
  const next = [call.gap - 1, call.gap + 1].filter((gap) => gap >= 0 && gap <= 5)
  return { ...call, stacked, open: works ? call.gap : next[Math.floor(roll() * next.length)] }
}

/** Seconds from the snap until the back has the ball. */
export const handoffAt = ({ kind }: RunCall) => RUNS[kind].at

/** Where the back is until then: beside the quarterback, then on the way past them. A toss starts on the side it goes to. */
export function backAt(call: RunCall, time: number): Point {
  const at = handoffAt(call)
  const moving = Math.min(at, HANDOFF.quick)
  const share = clamp((time - at + moving) / moving)
  const fake = call.kind === "counter" ? HANDOFF.fake * Math.sin(Math.PI * clamp(time / at)) ** 2 : 0
  return { x: call.side * ((call.kind === "toss" ? 1 : -1) * HANDOFF.beside + HANDOFF.run * share ** 2 - fake), z: HANDOFF.depth }
}

/** On a pass, the back stays in to block, and steps up to meet a blitzer. It doesn't buy more time: that's already counted. */
export function guardAt(call: RunCall, blitzer: Point | null, time: number): Point {
  const start = backAt(call, 0)
  const share = ease(clamp(time / 0.8))
  if (!blitzer) return { x: mix(start.x, -call.side * HANDOFF.aside, share), z: start.z }
  return { x: mix(start.x, blitzer.x + 0.15, share), z: mix(start.z, Math.max(-4.5, Math.min(-3.7, blitzer.z - 0.8)), share) }
}

/** The line on a run, time seconds after the snap. On a draw they pretend to protect a pass first. */
export function runLineAt({ kind, open }: Handoff, plan: Plan, time: number): { blockers: Point[]; rushers: Point[]; gap: number } {
  const squeeze = squeezeOf(plan)
  const late = kind === "draw" ? RUNS.draw.at - HANDOFF.quick : 0
  const set = pocketAt(Math.min(0.25, Math.min(time, late) / 2.9), -1, Math.min(time, late))
  const share = ease(clamp((time - late) / HANDOFF.opening))
  const drive = Math.min(1, Math.max(0, time - late) / HANDOFF.driving)
  const middle = gapAt(open, squeeze)
  // Everyone to the left of the gap goes left, and everyone to the right goes right.
  const to = [-3.6, -1.8, 0, 1.8, 3.6].map((x) => x * squeeze)
  for (let i = Math.min(4, open - 1), edge = middle - HANDOFF.room; i >= 0; i--) edge = (to[i] = Math.min(to[i], edge)) - HANDOFF.tight
  for (let i = Math.max(0, open), edge = middle + HANDOFF.room; i <= 4; i++) edge = (to[i] = Math.max(to[i], edge)) + HANDOFF.tight
  const blockers = set.blockers.map(({ x, z }, i) => ({ x: mix(x * squeeze, to[i], share), z: mix(z, HANDOFF.push, drive) + Math.sin(time * 11 + i * 2) * 0.05 }))
  // The ends hold the edges, and the tackles fill the gaps closest to the open one.
  const between = [1, 2, 3, 4].filter((gap) => gap !== open)
  const inner = [...between].sort((a, b) => Math.abs(a - open) - Math.abs(b - open)).slice(0, 2)
  const left = open === 0 ? 1 : 0
  const right = open === 5 ? 4 : 5
  const tackles = inner.map((gap) => (gap === left ? 2 : gap === right ? 3 : gap)).sort((a, b) => a - b)
  if (tackles[0] === tackles[1]) tackles[1] = open === 0 ? 3 : tackles[1]
  if (tackles[0] === tackles[1]) tackles[0] = 2
  const fill = (gap: number) => (gap === 0 ? to[0] - 0.95 : gap === 5 ? to[4] + 0.95 : (to[gap - 1] + to[gap]) / 2)
  const spots = [left, tackles[0], tackles[1], right].map(fill)
  const rushers = set.rushers.map(({ x, z }, i) => ({ x: mix(x * squeeze, spots[i], share), z: mix(z, HANDOFF.push + 0.6, drive) + Math.sin(time * 11 + AGAINST[i] * 2) * 0.05 }))
  return { blockers, rushers, gap: middle }
}

/** The defenders until they see that it's a run. Only a draw, or a blitz, gets them moving first. */
export function readingAt({ kind, stacked }: Handoff, { receivers, defense }: Plan, time: number): Point[] {
  const still = defendersAt(receivers, defense, 0)
  const moving = defendersAt(receivers, defense, time)
  return still.map((spot, i) => {
    const at = kind === "draw" || defense.jobs[i].kind === "rush" ? moving[i] : spot
    // On a defense that was drawn up to crowd the line, they already stand there.
    return stacked && !defense.crowded && i >= 3 && defense.jobs[i].kind !== "rush" ? crowd(at, i) : at
  })
}

/** The receivers until the handoff: a few steps upfield, on their way to block. */
export const stalkAt = ({ receivers }: Plan, time: number): Point[] => receivers.map(({ start, spread = 1 }) => ({ x: start.x * spread, z: start.z + 3 * Math.max(0, time - 0.1) }))

const REACTION = { corner: 0, linebacker: 1, safety: 2 }

/** The back has the ball. Everyone keeps the spot and the speed they had. */
export function startBackRun(run: Handoff, plan: Plan, time: number): Carry {
  const step = 0.02
  const moving = (at: (time: number) => Point[]): Mover[] => {
    const before = at(time - step)
    return at(time).map(({ x, z }, i) => ({ x, z, vx: (x - before[i].x) / step, vz: (z - before[i].z) / step }))
  }
  const defense: Defense = plan.defense
  const { chasing: { react, speed }, runs } = MODES[defense.mode]
  const line = runLineAt(run, plan, time)
  const { fooled = 0, wide = 0, around = 0 } = RUNS[run.kind]
  return startCarry(BACK, {
    runner: moving((at) => [backAt(run, at)])[0],
    defenders: moving((at) => readingAt(run, plan, at)),
    rushers: line.rushers,
    blockers: [...line.blockers, ...moving((at) => stalkAt(plan, at)).map((body) => ({ ...body, free: true }))],
    notice: defense.jobs.map((job, i) => {
      if (job.kind === "rush") return 0.05
      const who = i < 3 ? REACTION.corner : i === 3 ? REACTION.linebacker : REACTION.safety
      return Math.max(0.05, BACK.notice[who] + react * 1.5 + (run.stacked ? 0 : fooled > 0 ? fooled * runs.fooled : fooled) + wide - runs.sooner - (run.stacked ? BACK.ready : 0))
    }),
    shed: line.rushers.map((_, i) => (BACK.shed + ((i * 7 + run.open) % 4) * 0.25 + around) * (run.stacked ? BACK.rushed : 1) * runs.holds),
    speed: COVERAGE.speed + speed + BACK.chase + runs.chase,
    recharge: BACK.secure,
  })
}

/** An end guarding an edge leaves his block for a runner who tries to go around him, so going wide every time doesn't work. */
export function guardEdges({ open }: Handoff, run: Carry): Carry {
  const goes = (end: number, side: number) => run.runner.z < 1 && run.runner.x * side > run.rushers[end].x * side - BACK.edge
  const shed = run.shed.map((at, i) => ((i === 0 && open !== 0 && goes(0, -1)) || (i === 3 && open !== 5 && goes(3, 1)) ? Math.min(at, run.elapsed) : at))
  return { ...run, shed }
}

/** Where the called gap is, across the field. */
export const calledAt = (run: Handoff, plan: Plan) => gapAt(run.gap, squeezeOf(plan))

/** Which way the back goes until the player steers: at the gap that was called, then at the one that opened, then upfield. */
export function follow(run: Handoff, plan: Plan, { x, z }: Point): Point {
  const to = { x: gapAt(z < -3 ? run.gap : run.open, squeezeOf(plan)) - x, z: Math.max(0.4, -0.4 - z) }
  if (z > -0.6) return { x: 0, z: BACK.jog }
  const far = Math.hypot(to.x, to.z)
  return { x: (to.x / far) * BACK.jog, z: (to.z / far) * BACK.jog }
}
