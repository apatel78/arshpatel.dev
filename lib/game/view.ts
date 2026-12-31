import { VIEW } from "./config"

export const QB_DEPTH = 5 // yards behind the line

/** Camera and route width for a screen shape, where aspect is width divided by height. */
export function viewFor(aspect: number) {
  const { tall, wide } = VIEW
  const share = Math.min(1, Math.max(0, (aspect - tall.aspect) / (wide.aspect - tall.aspect)))
  const mix = (from: number, to: number) => from + (to - from) * share
  return { back: mix(tall.back, wide.back), eye: mix(tall.eye, wide.eye), fov: mix(tall.fov, wide.fov), spread: mix(tall.spread, wide.spread), turn: (mix(tall.turn, wide.turn) * Math.PI) / 180 }
}
