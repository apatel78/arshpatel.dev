import { type Carry, type Mover, startCarry } from "./carry"
import { CATCH_RUN, COVERAGE, type Mode, MODES } from "./config"
import type { Point } from "./throw"

// The receiver runs after the catch. Everyone keeps the spot and the speed they had when the ball arrived.

/** Where people are and how fast they're moving, from two moments that many seconds apart. later is how long ago the second one was. */
export const moving = (now: Point[], before: Point[], seconds: number, later = 0): Mover[] =>
  now.map(({ x, z }, i) => {
    const vx = (x - before[i].x) / seconds
    const vz = (z - before[i].z) / seconds
    return { x: x + vx * later, z: z + vz * later, vx, vz }
  })

export interface CatchStart {
  receivers: Mover[]
  defenders: Mover[]
  rushers: Point[]
  linemen: Point[]
  mode: Mode
}

/** The blockers are the linemen, then the other receivers from left to right. */
export function startCatchRun(receiver: number, { receivers, defenders, rushers, linemen, mode }: CatchStart): Carry {
  const { notice, shed, secure, chase, chaseTired } = CATCH_RUN
  return startCarry({ ...CATCH_RUN, chaseTired: { speed: chaseTired, fade: MODES[mode].chaseFade } }, {
    runner: receivers[receiver],
    defenders,
    rushers,
    blockers: [...linemen, ...receivers.filter((_, i) => i !== receiver).map((body) => ({ ...body, free: true }))],
    notice: defenders.map((_, i) => notice + MODES[mode].chasing.react + i * 0.03),
    shed: rushers.map((_, i) => shed + ((i * 7) % 4) * 0.2),
    speed: COVERAGE.speed + MODES[mode].chasing.speed + chase,
    recharge: secure,
  })
}

/** Where the receivers are during it, from left to right. */
export function receiversOn({ runner, blockers }: Carry, receiver: number): Point[] {
  const others = blockers.filter(({ free }) => free)
  return [...others.slice(0, receiver), runner, ...others.slice(receiver)]
}
