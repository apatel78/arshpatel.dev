import { CATCH, FIELD, LANE, MODES, SHORT } from "./config"
import { defendersAt } from "./coverage"
import { defendersOnPass, type Flight, playersOnPass, type Plan, receiverAt } from "./routes"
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
    const near = closest(ball, defendersOnPass(plan, flight, t))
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

/** The same as asking whether it looks "open", but the slow part is skipped for most throws. */
export function isOpen(plan: Plan, flight: Flight) {
  const { receivers, defenders } = playersOnPass(plan, flight, flight.time)
  return readPass(flight.target, receivers, defenders, flight.short).look === "open" && !inTheLane(plan, flight)
}

/** Who spoiled a pass, and how: from right behind the receiver, by stepping in front of the ball, or by running over to it. */
export interface Spoiled {
  defender: number
  how: "behind" | "lane" | "over"
}

const HANDS = { late: 0.2, near: 1.5 } // seconds before the catch, and yards from the receiver, that reaching the ball isn't cutting it off
const BEHIND = { across: 1.6, along: 3.5 } // yards from the receiver that count as right behind, when the ball is thrown

function spoiledBy({ receivers, defense }: Plan, { receiver, thrownAt }: Flight, defender: number): Spoiled {
  const [me, them] = [receiverAt(receivers[receiver], thrownAt), defendersAt(receivers, defense, thrownAt)[defender]]
  const trailing = Math.abs(them.x - me.x) < BEHIND.across && Math.abs(them.z - me.z) < BEHIND.along
  return { defender, how: trailing ? "behind" : "over" }
}

/** Whether someone in the lane got to the ball on its way, and not just as it reached the receiver. */
function cutOff(plan: Plan, flight: Flight, { at, defender }: { at: number; defender: number }) {
  if (flight.time - at > HANDS.late) return true
  const { receivers, defenders } = playersOnPass(plan, flight, at)
  const [me, them] = [receivers[flight.receiver], defenders[defender]]
  return Math.hypot(them.x - me.x, them.z - me.z) > HANDS.near
}

/** Decides a pass as it's thrown: what happens, and how long after the throw. */
export function settlePass(
  plan: Plan,
  flight: Flight,
  { random }: { random: () => number },
): { result: PassResult; at: number; spoiled?: Spoiled } {
  const { arms, tight } = MODES[plan.defense.mode]
  const lane = inTheLane(plan, flight, arms)
  if (lane) {
    const roll = random()
    const spoiled = cutOff(plan, flight, lane) ? { defender: lane.defender, how: "lane" as const } : spoiledBy(plan, flight, lane.defender)
    if (roll < LANE.stealChance) return { result: { kind: "intercepted", defender: lane.defender }, at: lane.at, spoiled }
    if (roll < LANE.stealChance + LANE.tipChance) return { result: { kind: "incomplete", why: "broken up" }, at: lane.at, spoiled }
  }
  const { receivers, defenders } = playersOnPass(plan, flight, flight.time)
  const result = resolvePass(flight.target, receivers, defenders, { random, short: flight.short, tight })
  const near = closest(flight.target, defenders)
  const fought = result.kind === "intercepted" || (result.kind === "incomplete" && near.distance < CATCH.contestRadius && result.why !== "out of bounds")
  return { result, at: flight.time, ...(fought && { spoiled: spoiledBy(plan, flight, near.index) }) }
}
