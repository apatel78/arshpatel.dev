import { CATCH, FIELD, LANE, MODES, SHORT } from "./config"
import { type Flight, playersOnPass, type Plan } from "./routes"
import { ballAt, type Point } from "./throw"

export type Miss = "off target" | "underthrown" | "broken up" | "out of bounds"

export type PassResult =
  | { kind: "complete"; receiver: number; dive: boolean } // caught where the ball came down; a dive ends the play there
  | { kind: "incomplete"; why: Miss }
  | { kind: "intercepted"; defender: number }

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)

function closest(target: Point, players: Point[]) {
  return players.reduce(
    (best, player, index) => {
      const distance = gap(target, player)
      return distance < best.distance ? { index, distance } : best
    },
    { index: -1, distance: Infinity },
  )
}

export type Look = "open" | "risky" | "nobody" | "danger"

/** Whether a throw looks good: used for the color of a receiver's bubble and for the result, so they always agree. */
export function readPass(target: Point, receivers: Point[], defenders: Point[], short = 0) {
  const receiver = closest(target, receivers)
  const defender = closest(target, defenders)
  const inBounds = Math.abs(target.x) <= FIELD.halfWidth
  const pressure = inBounds ? Math.max(0, 1 - defender.distance / CATCH.contestRadius) : 0
  // How far the receiver has to stretch: 0 is an easy catch, 1 is out of reach.
  const stretch = Math.min(1, Math.max(0, (receiver.distance - CATCH.easyReach) / (CATCH.reach - CATCH.easyReach)))
  const reachable = inBounds && stretch < 1

  let look: Look = "open"
  if (pressure > 0 && (short >= 0.5 || !reachable)) look = "danger"
  else if (!reachable) look = "nobody"
  else if (pressure > 0 || stretch > 0) look = "risky"
  return { look, reachable, stretch, receiver, defender, pressure }
}

/**
 * Decides a pass when the ball comes down. An easy ball to an open receiver is
 * always caught; chance only matters on a stretch or with a defender there.
 * random returns 0 to 1. The game gives each play its own dice, so a run can be replayed.
 */
export function resolvePass(
  target: Point,
  receivers: Point[],
  defenders: Point[],
  { random, short = 0, tight = 1 }: { random: () => number; short?: number; tight?: number },
): PassResult {
  if (Math.abs(target.x) > FIELD.halfWidth) return { kind: "incomplete", why: "out of bounds" }
  const { reachable, stretch, receiver, defender, pressure: near } = readPass(target, receivers, defenders, short)
  const pressure = Math.min(1, near * tight)
  const mix = (usual: number, underthrown: number) => usual + (underthrown - usual) * short

  const chance = (1 - stretch) * (1 - (1 - mix(CATCH.contestedChance, SHORT.contestedChance)) * pressure)
  if (reachable && random() < chance) return { kind: "complete", receiver: receiver.index, dive: receiver.distance > CATCH.dive }
  const steal = reachable ? mix(CATCH.interceptionChance, SHORT.interceptionChance) : CATCH.loneInterceptionChance
  if (random() < steal * pressure) return { kind: "intercepted", defender: defender.index }
  return { kind: "incomplete", why: short >= 0.5 ? "underthrown" : reachable && pressure > 0 ? "broken up" : "off target" }
}

/** The first defender a low ball passes close to, all the way to the receiver's hands, and when. */
export function inTheLane(plan: Plan, flight: Flight, arms = 0) {
  for (let t = 0.1; t < flight.time; t += 0.02) {
    const ball = ballAt(flight, t)
    if (ball.y > LANE.height || ball.z < 1) continue
    const near = closest(ball, playersOnPass(plan, flight, t).defenders)
    if (near.distance < LANE.reach + arms) return { at: t, defender: near.index }
  }
  return null
}

/** How a throw would turn out, as a color. */
export function lookAt(plan: Plan, flight: Flight): Look {
  if (inTheLane(plan, flight)) return "danger"
  const { receivers, defenders } = playersOnPass(plan, flight, flight.time)
  return readPass(flight.target, receivers, defenders, flight.short).look
}

/** Decides a pass as it's thrown: what happens, and how long after the throw. */
export function settlePass(
  plan: Plan,
  flight: Flight,
  { random }: { random: () => number },
): { result: PassResult; at: number } {
  const { arms, tight } = MODES[plan.defense.mode]
  const lane = inTheLane(plan, flight, arms)
  if (lane) {
    const roll = random()
    if (roll < LANE.stealChance) return { result: { kind: "intercepted", defender: lane.defender }, at: lane.at }
    if (roll < LANE.stealChance + LANE.tipChance) return { result: { kind: "incomplete", why: "broken up" }, at: lane.at }
  }
  const { receivers, defenders } = playersOnPass(plan, flight, flight.time)
  return { result: resolvePass(flight.target, receivers, defenders, { random, short: flight.short, tight }), at: flight.time }
}
