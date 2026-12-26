import { VIEW } from "./config"

export const QB_DEPTH = 5 // yards behind the line

/** Camera and route width for a screen shape, where aspect is width divided by height. */
export function viewFor(aspect: number) {
  const { tall, wide, widestRoute, margin } = VIEW
  const share = Math.min(1, Math.max(0, (aspect - tall.aspect) / (wide.aspect - tall.aspect)))
  const mix = (from: number, to: number) => from + (to - from) * share
  const fov = mix(tall.fov, wide.fov)
  const back = mix(tall.back, wide.back) // yards behind the quarterback

  // Squeeze the routes toward the middle until the widest one fits.
  const edge = Math.tan((fov * Math.PI) / 360) * aspect
  const visible = edge * (widestRoute.z + QB_DEPTH + back) * margin
  return { fov, back, spread: Math.min(1, visible / widestRoute.x) }
}
