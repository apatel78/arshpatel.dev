import { type Carry, type Mover, startCarry } from "./carry"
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
