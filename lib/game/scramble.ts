import { type Carry, type Mover, startCarry } from "./carry"
import type { Point } from "./throw"
import { COVERAGE, type Mode, MODES, SCRAMBLE } from "./config"

// The quarterback keeps the ball and runs: a carry that nobody expects yet, unless they've seen it before.

export interface Start {
  defenders: Mover[]
  rushers: Mover[]
  blockers: Mover[]
  mode: Mode
  loose?: number // a rusher who is already free, or -1
  blitzers?: number[]
  spy?: boolean // they expect it
}

export function startScramble(runner: Mover, { defenders, rushers, blockers, mode, loose = -1, blitzers = [], spy = false }: Start): Carry {
  const { notice, spyNotice, shed } = SCRAMBLE
  return startCarry(SCRAMBLE, {
    runner,
    defenders,
    rushers,
    blockers,
    notice: defenders.map((_, i) => (blitzers.includes(i) ? 0 : (spy ? spyNotice : notice) + MODES[mode].chasing.react + i * 0.06)),
    shed: rushers.map((_, i) => (i === loose ? 0 : shed + ((i * 7) % 4) * 0.3)),
    speed: COVERAGE.speed + MODES[mode].chasing.speed,
  })
}

/** Holding straight ahead behind the line goes through the nearest hole between a guard and a tackle, instead of into the center's back. Steering at all turns this off. */
export function stepUp({ runner, blockers, rushers }: Carry, steer: Point): Point {
  const line = blockers.filter(({ free }) => !free).sort((a, b) => a.x - b.x)
  if (steer.z < 0.5 || Math.abs(steer.x) > 0.3 || line.length < 5) return steer
  const holes = [[0, 1], [3, 4]].map(([a, b]) => ({ x: (line[a].x + line[b].x) / 2, z: (line[a].z + line[b].z) / 2 }))
  const busy = (hole: Point) => rushers.some(({ x, z }) => Math.hypot(x - hole.x, z - hole.z) < 0.9)
  const cost = (hole: Point) => Math.abs(hole.x - runner.x) + (busy(hole) ? 2 : 0)
  const hole = cost(holes[0]) <= cost(holes[1]) ? holes[0] : holes[1]
  if (runner.z > hole.z + 0.3) return steer
  const to = { x: hole.x - runner.x, z: Math.max(0.5, hole.z - runner.z) }
  const far = Math.hypot(to.x, to.z)
  return { x: (to.x / far) * SCRAMBLE.stepUp, z: (to.z / far) * SCRAMBLE.stepUp }
}
