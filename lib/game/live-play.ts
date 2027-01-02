import { breakawayOf, type Carry, makeMove, type Move, stepCarry, yardsRun, yardsTo } from "./carry"
import { moving, receiversOn, startCatchRun } from "./catch-run"
import { CATCH_RUN, FUMBLE, MODES, THROW } from "./config"
import { defendersAt, isBlitz } from "./coverage"
import type { PlayOutcome } from "./downs"
import { type PassResult, settlePass, type Spoiled } from "./pass"
import { backAt, follow, guardAt, guardEdges, type Handoff, handoffAt, readingAt, type RunCall, runLineAt, stalkAt, startBackRun } from "./handoff"
import { pocketAt, pocketSeconds } from "./pocket"
import { dice } from "./rng"
import { type Flight, type Plan, playersOnPass, receiverAt } from "./routes"
import { startScramble, stepUp } from "./scramble"
import { heading, steers } from "./steer"
import { ballAt, hurryAt, type Point, throwTo } from "./throw"
import { QB_DEPTH } from "./view"

// One play, from the snap to its result. No drawing, input or score here: the screen
// passes in what the player does and how much time went by, and reads back what happened.

export const SETTLE = 0.2 // seconds after the snap before a throw counts, so a double tap can't waste the play

/** What's decided before the snap. */
export interface Lineup {
  plan: Plan
  goal: number // yards to the goal line
  breaker: number // the rusher who gets free at the end, unless it's a blitz
  spy: boolean // they expect a run
  luck: number // the seed for this play's catches
  run?: Handoff | null // a handoff, instead of a pass
  back?: RunCall // where the running back lines up, on either
}

/** A thrown ball, and what will come of it. */
export interface Pass {
  flight: Flight
  settled: { result: PassResult; at: number; spoiled?: Spoiled }
}

export interface Result {
  outcome: PlayOutcome
  receiver: number // who caught it, or -1
  defender: number // who intercepted it, or -1
  landing: Point | null
  touchdown: boolean
  age: number
}

/** Who caught it, and how the run began. */
export interface Catch {
  receiver: number
  yards: number // downfield, when it was caught
  steered: boolean // until the player steers, the receiver jogs upfield alone
}

export interface LivePlay extends Lineup {
  time: number // since the snap
  pass: Pass | null
  carry: Carry | null // someone running with the ball
  steered?: boolean // whether the player has taken over from the running back
  caught: Catch | null // set when that's a receiver, and the pass is gone by then
  result: Result | null
}

/** A different one for every play of every run, and the same again when a run is replayed. */
export const luckOf = (seed: number, count: number) => seed * 101 + count

export const newPlay = (lineup: Lineup): LivePlay => ({ ...lineup, time: 0, pass: null, carry: null, caught: null, result: null })

/** Seconds before the sack. */
export const pocketOf = ({ plan }: LivePlay) => pocketSeconds(isBlitz(plan.defense))

/** Whether the quarterback still has the ball in the pocket, and has settled. */
export const canAct = ({ time, pass, carry, result, run }: LivePlay) => !run && !pass && !carry && !result && time >= SETTLE

/** Whether the camera is behind someone running with the ball, instead of being the quarterback. */
export const following = ({ carry, caught, run }: LivePlay) => Boolean(carry && (caught || run))

/** How many times faster than real time the play goes. */
export const hurriedBy = ({ carry, result }: LivePlay) => (carry && !result ? breakawayOf(carry) : 1)

/** Where the running back is, before or without a handoff. */
export function backOn({ plan, run, back }: LivePlay, time: number): Point | null {
  if (run) return backAt(run, time)
  if (!back) return null
  const blitzer = plan.defense.jobs.findIndex(({ kind }) => kind === "rush")
  return guardAt(back, blitzer < 0 ? null : defendersAt(plan.receivers, plan.defense, time)[blitzer], time)
}

/** Whether a number held since then has become a bullet. */
export const isBullet = ({ time }: LivePlay, since: number) => time - since >= THROW.bulletHold

/** A throw to this receiver right now. weak is how many yards short it comes down. */
export function aimAt(play: LivePlay, receiver: number, bullet: boolean, weak = 0) {
  return throwTo(play.plan, receiver, play.time, bullet ? "bullet" : "lob", hurryAt(play.time / pocketOf(play)), weak)
}

/** Throws the ball. What comes of it is decided now, and happens when it gets there. */
export function throwBall(play: LivePlay, receiver: number, bullet: boolean): LivePlay {
  if (!canAct(play)) return play
  const good = aimAt(play, receiver, bullet)
  const { from, chance, yards } = THROW.weak
  const weak = good.target.z >= from && dice(play.luck * 17 + 3)() < chance
  const flight = weak ? aimAt(play, receiver, bullet, yards) : good
  return { ...play, pass: { flight, settled: settlePass(play.plan, flight, { random: dice(play.luck) }) } }
}

/** Where a thrown ball comes down, or gets knocked down. */
export const landingOf = ({ flight, settled }: Pass): Point => (settled.at < flight.time ? ballAt(flight, settled.at) : flight.target)

/** Where the linemen are. used is how much of the time before the sack has gone, from 0 to 1. */
export function linemenAt({ plan, breaker }: LivePlay, used: number, time: number) {
  const blitz = isBlitz(plan.defense)
  const line = pocketAt(used, blitz ? -1 : breaker, time)
  // On a narrow screen the line is squeezed like everything else.
  const { spread = 1 } = plan.receivers[0]
  const place = ({ x, z }: Point) => ({ x: x * (0.4 + spread * 0.6), z })
  return { blockers: line.blockers.map(place), rushers: line.rushers.map(place), free: line.free, breaker, blitz }
}

/** The linemen on a play that's under way. After a throw the pocket holds, so nobody arrives late. */
export function lineAt(play: LivePlay, time: number) {
  if (play.run) return { ...runLineAt(play.run, play.plan, time), free: 0, breaker: -1, blitz: true }
  const pocket = pocketOf(play)
  const thrown = play.pass ? play.pass.flight.thrownAt / pocket : 1
  return linemenAt(play, Math.min(1, play.time / pocket, Math.max(thrown, 0.7)), time)
}

/** Where everyone else is. */
export function playersAt({ plan, pass, carry, caught, run }: LivePlay, time: number): { receivers: Point[]; defenders: Point[] } {
  if (carry && caught) return { receivers: receiversOn(carry, caught.receiver), defenders: carry.defenders }
  if (run) return carry ? { receivers: carry.blockers.filter(({ free }) => free), defenders: carry.defenders } : { receivers: stalkAt(plan, time), defenders: readingAt(run, plan, time) }
  if (pass) return playersOnPass(plan, pass.flight, time - pass.flight.thrownAt)
  return {
    receivers: plan.receivers.map((receiver) => receiverAt(receiver, time)),
    defenders: carry?.defenders ?? defendersAt(plan.receivers, plan.defense, time),
  }
}

/** Tuck the ball and run. */
export function scramble(play: LivePlay): LivePlay {
  if (!canAct(play)) return play
  const { plan, time, spy } = play
  const line = linemenAt(play, Math.min(1, time / pocketOf(play)), time)
  const carry = startScramble({ x: 0, z: -QB_DEPTH }, {
    defenders: defendersAt(plan.receivers, plan.defense, time),
    rushers: line.rushers,
    blockers: line.blockers,
    mode: plan.defense.mode,
    loose: !line.blitz && line.free > 0 ? line.breaker : -1,
    blitzers: plan.defense.jobs.flatMap((job, i) => (job.kind === "rush" ? [i] : [])),
    spy,
  })
  return { ...play, carry }
}

/** A juke or a spin, which sometimes fails. side is -1 for left, 1 for right, or 0 to go away from the closest chaser. */
export function dodge(play: LivePlay, kind: Move, side: number): LivePlay {
  if (!play.carry || play.result) return play
  const unlucky = dice(play.luck * 31 + play.carry.moves + 7)() < MODES[play.plan.defense.mode].fails
  return { ...play, carry: makeMove(play.carry, kind, side, unlucky) }
}

/** The end of a run or a sack, unless the ball comes loose. */
function bringDown(play: LivePlay, outcome: PlayOutcome, more: Partial<Result> = {}): LivePlay {
  const { carry, luck } = play
  const chance = !carry ? FUMBLE.sack : carry.end !== "tackled" ? 0 : carry.reader >= 0 ? FUMBLE.failed : FUMBLE.tackle
  const loose = dice(luck * 13 + 5)() < chance
  return finish(play, loose ? { kind: "fumbled", yards: "yards" in outcome ? outcome.yards : 0 } : outcome, more)
}

function finish(play: LivePlay, outcome: PlayOutcome, { landing = null, receiver = -1, defender = -1 }: Partial<Result> = {}): LivePlay {
  const touchdown = (outcome.kind === "complete" || outcome.kind === "run") && outcome.yards >= play.goal
  return { ...play, result: { outcome, receiver, defender, landing, touchdown, age: 0 } }
}

/** The ball comes down to a receiver, who runs with it unless the play ends right there. */
function catchIt(play: LivePlay, pass: Pass, { receiver, dive }: { receiver: number; dive: boolean }): LivePlay {
  const { goal, time } = play
  const landing = landingOf(pass)
  // Speeds come from just before the ball arrived, since the receiver waits for it there.
  const arrived = pass.flight.thrownAt + pass.settled.at
  const [before, then] = [arrived - 0.02, arrived].map((at) => playersAt(play, at))
  const receivers = moving(then.receivers, before.receivers, 0.02, time - arrived)
  const defenders = moving(then.defenders, before.defenders, 0.02, time - arrived)
  const spot = receivers[receiver]
  const wrapped = defenders.some(({ x, z }) => Math.hypot(x - spot.x, z - spot.z) < CATCH_RUN.wrapped)
  const scored = Math.max(landing.z, spot.z) >= goal
  if (scored || dive || wrapped) return finish(play, { kind: "complete", yards: scored ? goal : yardsTo(dive ? landing.z : spot.z, goal) }, { landing, receiver })
  const line = lineAt(play, time)
  const carry = startCatchRun(receiver, {
    receivers,
    defenders,
    rushers: line.rushers,
    linemen: line.blockers,
    mode: play.plan.defense.mode,
  })
  return { ...play, pass: null, carry, caught: { receiver, yards: yardsTo(spot.z, goal), steered: false } }
}

/** One moment of the play. steer is the way a runner goes: x is right and z is downfield. After the result, only its age changes. */
export function stepPlay(last: LivePlay, steer: Point, seconds: number): LivePlay {
  if (last.result) return { ...last, result: { ...last.result, age: last.result.age + seconds } }
  const play = { ...last, time: last.time + seconds }
  const { plan, goal, time, pass } = play

  if (play.carry && play.caught) {
    const steered = play.caught.steered || steers(steer)
    play.caught = { ...play.caught, steered }
    play.carry = stepCarry(play.carry, steered ? heading(steer) : { x: 0, z: CATCH_RUN.jog }, [], goal, seconds)
    if (!play.carry.end) return play
    const yards = yardsRun(play.carry, goal)
    return bringDown(play, { kind: "complete", yards, after: Math.max(0, yards - play.caught.yards) }, { receiver: play.caught.receiver })
  }
  if (play.run) {
    if (!play.carry) return time < handoffAt(play.run) ? play : { ...play, carry: startBackRun(play.run, plan, time) }
    play.steered ||= steers(steer)
    const way = play.steered ? heading(steer) : follow(play.run, plan, play.carry.runner)
    play.carry = stepCarry(guardEdges(play.run, play.carry), way, readingAt(play.run, plan, time), goal, seconds, runLineAt(play.run, plan, time))
    return play.carry.end ? bringDown(play, { kind: "run", yards: yardsRun(play.carry, goal), by: "back" }) : play
  }
  if (play.carry) {
    play.carry = stepCarry(play.carry, stepUp(play.carry, steer), defendersAt(plan.receivers, plan.defense, time), goal, seconds)
    return play.carry.end ? bringDown(play, { kind: "run", yards: yardsRun(play.carry, goal) }) : play
  }
  if (pass) {
    if (time - pass.flight.thrownAt < pass.settled.at) return play
    const { result } = pass.settled
    if (result.kind === "complete") return catchIt(play, pass, result)
    return finish(play, result, {
      landing: landingOf(pass),
      defender: result.kind === "intercepted" ? result.defender : -1,
    })
  }
  return time >= pocketOf(play) ? bringDown(play, { kind: "sack" }) : play
}

/** Where the whole defense lines up, as if the field were full width: the four on the line, then everyone behind them. */
export function linedUp(play: LivePlay): Point[] {
  const { plan, run } = play
  const { spread = 1 } = plan.receivers[0]
  const behind = run ? readingAt(run, plan, 0) : defendersAt(plan.receivers, plan.defense, 0)
  return [...pocketAt(0, -1).rushers, ...behind.map(({ x, z }) => ({ x: x / spread, z }))]
}
