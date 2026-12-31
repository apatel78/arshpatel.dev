import { Body, Carry, readyFor } from "@/lib/game/carry"
import { CATCH, CATCH_RUN, FIELD, THROW, VIEW } from "@/lib/game/config"
import { defendersAt, isBlitz } from "@/lib/game/coverage"
import type { Downs } from "@/lib/game/downs"
import {
  ballInFlight,
  type Bubble,
  drawArrow,
  drawBall,
  drawBubble,
  drawDust,
  drawField,
  drawHands,
  drawPlayer,
  drawRing,
  drawTackled,
  makeCrowd,
  makeView,
  placeBubbles,
  project,
  ROUTE_COLORS,
  type Spot,
  type View,
} from "@/lib/game/field-art"
import { backOn, following, isBullet, landingOf, lineAt, type LivePlay, playersAt, pocketOf, type Result } from "@/lib/game/live-play"
import { AGAINST } from "@/lib/game/pocket"
import { playersOnPass, receiverAt } from "@/lib/game/routes"
import { type Facing, makeSheet, type Sheet, stride, TEAMS } from "@/lib/game/sprites"
import { ballAt, type Point } from "@/lib/game/throw"
import { QB_DEPTH, viewFor } from "@/lib/game/view"

// Draws one frame of the game: where the camera is, then everyone on the field.

export type Phase = "title" | "ready" | "live" | "result" | "over"

type Ctx = CanvasRenderingContext2D

const KEY_TURN = 1.5 // radians a second
const AFTER_CATCH = 0.8 // seconds of running before the tackle
const CLOSE = 1.5 // yards the camera stays behind a runner

const FADE = 0.15 // seconds to go see-through, or back
const DUST = 0.45 // seconds it hangs in the air
const LEAN = 0.35 // how far a juke tips the runner over
const STAGGER = 0.3 // and how far a missed step tips a defender
const ARMS = 1.7 // yards between a runner and the ones they're holding off
const PILE = 2.3 // yards to each side of a tackle that everyone else clears
const FLASH = 0.25 // seconds the bar flashes when a move isn't ready
const CONTACT = 0.12 // seconds from the end of a run to the tackler landing on the runner

const CHASER = 9 // yards from the receiver that a chaser off the screen gets an arrow
const CROUCH = 1.7 // yards tall for the linemen while they block, low enough to see over
const STANCE = 1.35 // and before the snap
const RUSHING = 1.12 // how much taller the rushers stand, so you can see them coming
const BULK = 1.12 // how much wider they are than everyone else

export interface Art {
  us: Sheet
  them: Sheet
}
export const makeArt = (): Art => ({ us: makeSheet(TEAMS.comets, true), them: makeSheet(TEAMS.foxes, true) })

export interface Scene {
  view: View
  crowd: HTMLCanvasElement[]
  clock: number // when the last frame was drawn
  solid: Record<string, number> // how solid each player is, from 0.5 to 1, for those not at 1
  dust: (Point & { side: number; at: number }) | null // where the last juke started, and when
  juking: boolean
  cutIn: number // the last frame's, to notice a sharp turn that fooled someone
}
export const makeScene = (width: number, height: number): Scene => ({
  view: makeView(width, height),
  crowd: makeCrowd(544, Math.round(height * 0.6)),
  clock: 0,
  solid: {},
  dust: null,
  juking: false,
  cutIn: 0,
})

/** Where the camera is heading. The view eases toward it. */
export interface Camera {
  back: number // yards behind the quarterback
  facing: number // where the head is turning to, in radians
  chase: { x: number; from: Pick<View, "x" | "behind" | "eye" | "yaw">; since: number } | null // following a receiver, and where the view was when they caught it
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share

/** How fast the play goes: slowed while the camera is on its way to a receiver, then back to normal. */
export const paceOf = ({ caught, result }: LivePlay, { chase }: Camera) => {
  const share = Math.min(1, (chase?.since ?? 0) / CATCH_RUN.handover)
  return caught && !result ? mix(CATCH_RUN.slow, 1, share ** 2) : 1
}

/** After a catch, or on a handoff: gets behind the runner and faces downfield. calm goes there at once. */
function followRunner(view: View, camera: Camera, runner: Point, { back, eye, follow }: typeof VIEW.receiver, seconds: number, calm: boolean) {
  camera.chase ??= { x: runner.x, from: { x: view.x, behind: view.behind, eye: view.eye, yaw: view.yaw }, since: 0 }
  const { chase } = camera
  chase.since += seconds
  // A little late to each side, so a cut or a juke shows
  chase.x += (runner.x - chase.x) * (1 - Math.exp(-seconds * follow))
  const time = calm ? 1 : Math.min(1, chase.since / CATCH_RUN.handover)
  const share = time * time * (3 - 2 * time)
  view.x = mix(chase.from.x, chase.x, share)
  view.behind = mix(chase.from.behind, back - runner.z, share)
  view.eye = mix(chase.from.eye, eye, share)
  view.yaw = mix(chase.from.yaw, 0, share)
}

/** Follows a runner, watches a thrown ball, or looks around. push is how hard the player turns, from -1 to 1. */
export function moveCamera(view: View, camera: Camera, { phase, play, clock, push, seconds, calm }: { phase: Phase; play: LivePlay; clock: number; push: number; seconds: number; calm: boolean }) {
  const { turn } = view
  const { pass, carry } = play
  if (carry && play.caught) return followRunner(view, camera, carry.runner, VIEW.receiver, seconds, calm)
  // On a handoff it leaves the quarterback at the snap, so the gap is in view before the back has the ball.
  if (play.run && (phase === "live" || phase === "result")) return followRunner(view, camera, carry?.runner ?? backOn(play, play.time)!, VIEW.runner, seconds, calm)
  camera.chase = null
  // On a run the camera goes with the runner, and closes in if it started further back.
  if (carry) {
    view.x = carry.runner.x
    camera.back += (Math.min(camera.back, CLOSE) - camera.back) * (1 - Math.exp(-seconds * 5))
    view.behind = camera.back - carry.runner.z
    camera.facing = Math.max(-0.45, Math.min(0.45, carry.runner.vx * 0.05))
  } else {
    camera.back = viewFor(view.width / view.height).back
    view.x = 0
    view.behind = QB_DEPTH + camera.back
  }
  if (pass) {
    const landing = landingOf(pass)
    camera.facing = Math.atan2(landing.x, landing.z + view.behind)
  } else if (!carry && (phase === "ready" || phase === "live")) {
    camera.facing += push * KEY_TURN * seconds
  }
  camera.facing = Math.max(-turn, Math.min(turn, camera.facing))
  view.yaw += (camera.facing - view.yaw) * (1 - Math.exp(-seconds * (pass ? 5 : 14)))
  view.eye += ((pass ? VIEW.watch : (carry?.end === "tackled" ? 0.8 : VIEW.eye)) - view.eye) * (1 - Math.exp(-seconds * (pass ? 4 : 14)))
  if (phase === "title" || phase === "over") view.yaw = Math.sin(clock * 0.25) * 0.25
}

export interface Frame {
  phase: Phase
  play: LivePlay
  downs: Downs
  clock: number // since the game opened, for animation
  hands: Spot | null // where a thrown ball left from
  hold: { receiver: number; since: number } | null // a number being held
  top: number // game pixels the scoreboard covers
  calm: boolean // no spinning view
  refused: number // when a juke or a spin was last pressed too soon
}

/** Someone or something standing on the field. The furthest are drawn first. */
interface Figure {
  z: number
  draw: () => void
}

/** A frame, with what the drawing below shares. */
interface Shot extends Frame, Art {
  ctx: Ctx
  view: View
  scene: Scene
  seconds: number // since the last frame
  time: number // since the snap, running on a little after a result
  running: boolean
  receivers: Point[]
  defenders: Point[]
}

/** How someone moving from one spot to another a tenth of a second later is running. */
const gait = ({ clock, running }: Shot, from: Point, to: Point, i: number) => stride(clock, running ? Math.hypot(to.x - from.x, to.z - from.z) * 10 : 0, i)

const facing = ({ running }: Shot, from: Point, to: Point, still: Facing): Facing =>
  !running || Math.abs(to.x - from.x) < Math.abs(to.z - from.z) * 1.2 ? still : to.x > from.x ? "right" : "left"

/** Where a body is, or where it slows to a stop after the play is over. */
function coast({ x, z, vx, vz }: Body, result: Result | null) {
  const more = result ? (1 - Math.exp(-result.age * 5)) / 5 : 0
  const speed = Math.hypot(vx, vz) * (result ? Math.exp(-result.age * 5) : 1)
  return { x: x + vx * more, z: z + vz * more, speed }
}

/** Fades someone who would hide the receiver from the camera, or is right in front of it. Once the play is over everyone is solid. */
const seeThrough = ({ ctx, view, play, scene, seconds }: Shot, name: string, { x, z }: Point, draw: () => void) => () => {
  const runner = following(play) && !play.result && play.carry?.runner
  const near = z + view.behind
  const hides = runner && ((z < runner.z - 0.25 && Math.abs(x - runner.x) < 1.2) || near < 3.5)
  // Only the closest chaser matters here. Teammates and everyone else in the way nearly disappear, so they don't pile up.
  const chasers = play.carry?.defenders ?? []
  const closest = runner && chasers.reduce((best, body) => (Math.hypot(body.x - runner.x, body.z - runner.z) < Math.hypot(best.x - runner.x, best.z - runner.z) ? body : best))
  const goal = !hides ? 1 : closest && closest.x === x && closest.z === z ? 0.5 : 0.15
  const was = scene.solid[name] ?? 1
  const step = (0.85 / FADE) * seconds
  const solid = goal < was ? Math.max(goal, was - step) : Math.min(goal, was + step)
  scene.solid[name] = solid
  ctx.globalAlpha = solid
  draw()
  ctx.globalAlpha = 1
}

/** Tips whatever draw draws to one side, with the feet staying where they are. */
function tipped(ctx: Ctx, view: View, { x, z }: Point, lean: number, draw: () => void) {
  const feet = project(view, x, 0, z).y
  ctx.save()
  ctx.transform(1, 0, lean, 1, -lean * feet, 0)
  draw()
  ctx.restore()
}

/** Whether someone is close enough to the runner to be held off, in the moment after a catch when nobody can tackle. */
const holdsOff = ({ style, elapsed, runner, end }: Carry, { x, z }: Point) =>
  !end && elapsed < (style.grace?.lasts ?? 0) && Math.hypot(x - runner.x, z - runner.z) < ARMS

/** Where a body is after the play. Anyone standing over a tackle steps aside, so you can see it. */
function clear(play: LivePlay, at: ReturnType<typeof coast>) {
  if (!play.result || !following(play) || play.carry?.end !== "tackled") return at
  const pile = coast(play.carry!.runner, play.result)
  const side = at.x - pile.x
  if (Math.abs(side) > PILE || at.z > pile.z + 1.2 || at.z < pile.z - 6) return at
  const share = Math.min(1, play.result.age / 0.35)
  return { ...at, x: mix(at.x, pile.x + (side < 0 ? -PILE : PILE), share), speed: share < 1 ? 4 : at.speed }
}

/** Someone running freely, or shoving in a block. */
function bodyFigure(shot: Shot, sheet: Sheet, body: Body, i: number, { blocking, still }: { blocking: boolean; still: "up" | "down" }): Figure {
  const { ctx, view, clock, play, calm } = shot
  const at = clear(play, coast(body, play.result))
  const step = stride(clock, blocking ? 2 : at.speed, i)
  const side = Math.abs(body.vx) > Math.abs(body.vz) * 1.2 && at.speed > 1
  const images = blocking ? (still === "up" ? sheet.pushUp : sheet.pushDown) : sheet[side ? (body.vx > 0 ? "right" : "left") : still]
  // Off balance after a juke, a sharp turn or a shove
  const stagger = body.dazed && !calm && !play.result ? (body.x < play.carry!.runner.x ? STAGGER : -STAGGER) : 0
  const draw = () => (body.down ? drawTackled(ctx, view, sheet.left[1], at.x, at.z) : tipped(ctx, view, at, stagger, () => drawPlayer(ctx, view, images[step.frame], at.x, at.z, step.lift)))
  return { z: at.z, draw: seeThrough(shot, sheet === shot.us ? `us ${i}` : `them ${i}`, at, draw) }
}

/** Who made the tackle on a receiver: whoever is closest and on their feet. */
function tacklerOf({ runner, end, defenders, rushers }: Carry): Body | null {
  if (end !== "tackled") return null
  const away = ({ x, z, dazed }: Body) => (dazed ? 99 : Math.hypot(x - runner.x, z - runner.z))
  return [...defenders, ...rushers].reduce((best, body) => (away(body) < away(best) ? body : best))
}

/** He dives onto the runner, wherever the runner slides to, and lands across the legs, so the runner's helmet and the ball still show. */
function tackleFigure({ ctx, view, them, play }: Shot, body: Body, runner: Body): Figure {
  const to = coast(runner, play.result)
  const share = Math.min(1, play.result!.age / CONTACT)
  const side = body.x < runner.x ? -1 : 1
  const x = mix(body.x, to.x - 0.8, share)
  const z = mix(body.z, to.z - 0.3, share)
  return { z: Math.min(z, to.z - 0.3), draw: () => drawTackled(ctx, view, side < 0 ? them.right[1] : them.left[1], x, z, (1 - share) * 0.9) }
}

/** The receiver with the ball, seen from behind. */
function runnerFigure({ ctx, view, us, play, clock, calm }: Shot, carry: Carry): Figure {
  const { runner, move, end, style } = carry
  const { result } = play
  const { x, z, speed } = coast(runner, result)
  const age = result?.age ?? 0
  const down = end === "tackled" && age >= CONTACT
  const party = result?.touchdown && age > 0.6
  const jump = party ? Math.abs(Math.sin(clock * 7)) * 1.2 : 0
  const step = party ? { frame: 0 as const, lift: 0 } : stride(clock, speed, 1)
  const turn = move?.kind === "spin" ? Math.floor((1 - move.left / style.spin.lasts) * 4) : 0
  const juke = move?.kind === "juke" && !result
  const fending = !move && [...carry.defenders, ...carry.rushers].some((body) => holdsOff(carry, body))
  const facing: Facing = party ? "down" : juke ? (move.side > 0 ? "right" : "left") : (["up", "right", "down", "left"] as const)[(turn * (move?.side ?? 1) + 4) % 4]
  return {
    z: z - 0.1,
    draw: () => {
      if (!result) drawRing(ctx, view, { x, z }, "#ffd21f", 0.8, true)
      if (down) drawTackled(ctx, view, us.right[1], x, z)
      else {
        // Tips over toward the cut, with the feet staying where they are
        const lean = juke && !calm ? -move.side * LEAN * Math.sin((1 - move.left / style.juke.lasts) * Math.PI) : 0
        const image = fending ? us.pushUp[step.frame] : us[facing][step.frame]
        tipped(ctx, view, { x, z }, lean, () => drawPlayer(ctx, view, image, x, z, jump + step.lift))
      }
      if (result?.outcome.kind !== "fumbled") drawBall(ctx, view, x + (down ? 0.6 : 0.5), party ? 3.1 + jump : down ? 0.4 : 1.15 + step.lift, z, 0)
    },
  }
}

function receiverFigures(shot: Shot): Figure[] {
  const { ctx, view, us, play, clock, time } = shot
  const { plan, goal, result, carry } = play
  if (carry && following(play)) {
    const others = carry.blockers.filter(({ free }) => free)
    return [runnerFigure(shot, carry), ...others.map((body, i) => bodyFigure(shot, us, body, i + 2, { blocking: body.left > 0 && !result, still: "up" }))]
  }
  return shot.receivers.map((spot, i) => {
    if (result?.receiver === i && result.outcome.kind === "complete" && result.landing) {
      // Run on after the catch, then get tackled or celebrate. A long stretch is a diving catch.
      const { landing } = result
      const dive = !result.touchdown && Math.hypot(landing.x - spot.x, landing.z - spot.z) > CATCH.dive
      const share = dive ? 1 : Math.min(1, result.age / AFTER_CATCH)
      const reach = Math.min(1, result.age / 0.12)
      const stop = Math.min(result.touchdown ? goal + 4 : result.outcome.yards, goal + FIELD.endZone - 1)
      const from = spot.z + (landing.z - spot.z) * reach
      const z = dive ? from : from + (Math.max(from, stop) - from) * share
      const x = spot.x + (landing.x - spot.x) * reach
      const jump = result.touchdown && share === 1 ? Math.abs(Math.sin(clock * 7)) * 1.2 : 0
      return {
        z: z - 1.5, // in front of anyone nearby
        draw: () => {
          if (share === 1 && !result.touchdown) drawTackled(ctx, view, us.right[1], x, z)
          else {
            const step = stride(clock, share === 1 ? 0 : 6, i)
            drawPlayer(ctx, view, share === 1 ? us.down[0] : us.up[step.frame], x, z, jump + step.lift)
          }
          // Held overhead after a touchdown, otherwise tucked under an arm
          const height = result.touchdown && share === 1 ? 3.1 + jump : share === 1 ? 0.4 : 1.1
          drawBall(ctx, view, x + 0.6, height, z, 0)
        },
      }
    }
    const ahead = play.run ? playersAt(play, time + 0.1).receivers[i] : receiverAt(plan.receivers[i], time + 0.1)
    const step = gait(shot, spot, ahead, i)
    // Coming back for the ball, or stopped and waiting for it, they face the quarterback.
    const back = time > 0.5 && ahead.z - spot.z < 0.02 && Math.abs(ahead.x - spot.x) < 0.3
    return { z: spot.z, draw: () => drawPlayer(ctx, view, us[facing(shot, spot, ahead, back ? "down" : "up")][step.frame], spot.x, spot.z, step.lift) }
  })
}

function defenderFigures(shot: Shot): Figure[] {
  const { ctx, view, them, play, time, defenders } = shot
  const { plan, pass, carry, result } = play
  if (carry && following(play)) {
    const { runner, blockers } = carry
    const tackler = tacklerOf(carry)
    return carry.defenders.map((body, i) => {
      if (body === tackler) return tackleFigure(shot, body, runner)
      const blocking = holdsOff(carry, body) || (!result && blockers.some(({ on, left }) => on === i && left > 0))
      return bodyFigure(shot, them, body, i + 3, { blocking, still: body.vz > 1 ? "up" : "down" })
    })
  }
  // After a catch the closest defender makes the tackle. After a pick, he goes to the ball.
  const chase = result?.landing && (result.defender >= 0 || (result.receiver >= 0 && !result.touchdown)) ? result.landing : null
  const gaps = defenders.map((spot) => (chase ? Math.hypot(spot.x - chase.x, spot.z - chase.z) : 0))
  const chaser = !chase ? -1 : result!.defender >= 0 ? result!.defender : gaps.indexOf(Math.min(...gaps))
  const later = pass
    ? playersOnPass(plan, pass.flight, time - pass.flight.thrownAt + 0.1).defenders
    : carry
      ? carry.defenders.map(({ x, z, vx, vz }) => ({ x: x + vx * 0.1, z: z + vz * 0.1 }))
      : play.run ? playersAt(play, time + 0.1).defenders : defendersAt(plan.receivers, plan.defense, time + 0.1)
  return defenders.map((covering, i) => {
    let spot = covering
    let dive = 0 // the tackle, from leaving the ground to landing
    if (chase && i === chaser && gaps[i] < 9) {
      const pick = result!.defender >= 0
      const share = Math.min(1, result!.age / (pick ? 0.15 : AFTER_CATCH))
      const yards = result!.outcome.kind === "complete" ? result!.outcome.yards : chase.z
      const goalSpot = pick ? chase : { x: chase.x + 0.7, z: Math.max(chase.z, yards) + 0.3 }
      if (!pick) dive = Math.max(0, (share - 0.8) / 0.2)
      spot = { x: spot.x + (goalSpot.x - spot.x) * share, z: spot.z + (goalSpot.z - spot.z) * share }
    }
    const still = time < 0.5 || (carry && carry.elapsed >= carry.notice[i]) || plan.defense.jobs[i].kind === "rush" ? "down" : "up"
    const step = gait(shot, covering, later[i], i + 3)
    return {
      z: spot.z,
      draw: () => {
        if (carry?.defenders[i].down) drawTackled(ctx, view, them.left[1], spot.x, spot.z)
        else if (dive > 0) drawTackled(ctx, view, them.left[1], spot.x, spot.z, (1 - dive) * 0.9)
        else drawPlayer(ctx, view, them[facing(shot, spot, later[i], still)][step.frame], spot.x, spot.z, step.lift)
        if (result?.defender === i) drawBall(ctx, view, spot.x + 0.6, 1.1, spot.z, 0)
      },
    }
  })
}

function linemanFigures(shot: Shot): Figure[] {
  const { ctx, view, us, them, play, clock, time, running } = shot
  const { carry } = play
  const pocketed = lineAt(play, time)
  const tackler = carry && following(play) && play.result ? tacklerOf(carry) : null
  const line = carry ? { ...pocketed, blockers: carry.blockers.filter(({ free }) => !free), rushers: carry.rushers, free: carry.shed.includes(0) ? 1 : 0 } : pocketed
  const rise = Math.min(1, play.time / 0.25)
  const tall = STANCE + (CROUCH - STANCE) * rise
  const lineman = (sheet: Sheet, facing: "up" | "down", { x, z }: Point, i: number, grow: number, loose: boolean): Figure => {
    // Short, choppy steps while locked up, and a full stride once free
    const step = stride(clock, running ? (loose ? 6 : 2) : 0, i)
    const pushing = running && !loose && play.time > 0.12
    const images = pushing ? (facing === "up" ? sheet.pushUp : sheet.pushDown) : sheet[facing]
    return { z, draw: seeThrough(shot, `line ${i}`, { x, z }, () => drawPlayer(ctx, view, images[step.frame], x, z, step.lift * (loose ? 1 : 0.4), tall * grow, (BULK * CROUCH) / tall)) }
  }
  return [
    ...line.blockers.map((spot, i) =>
      // Whoever lost the rusher ends up on the ground.
      !line.blitz && line.free > 0.25 && AGAINST[line.breaker] === i
        ? { z: spot.z, draw: () => drawTackled(ctx, view, us.right[0], spot.x, spot.z) }
        : lineman(us, "up", spot, i, 1, false),
    ),
    ...line.rushers.map((spot, i) =>
      tackler && carry?.rushers[i] === tackler
        ? tackleFigure(shot, tackler, carry.runner)
        :       carry?.rushers[i].down
        ? { z: spot.z, draw: () => drawTackled(ctx, view, them.left[1], spot.x, spot.z) }
        : lineman(them, "down", spot, i + 5, RUSHING, carry ? carry.elapsed >= carry.shed[i] : !line.blitz && line.free > 0 && i === line.breaker),
    ),
  ]
}

/** The running back until a handoff or while blocking, and the quarterback once the view has left them. */
function backfieldFigures(shot: Shot): Figure[] {
  const { ctx, view, us, play, time, clock, running, phase } = shot
  const { run, carry, plan } = play
  const all: Figure[] = []
  const back = carry && run ? null : backOn(play, time)
  if (back) {
    const next = backOn(play, time + 0.1)!
    const step = stride(clock, running ? Math.hypot(next.x - back.x, next.z - back.z) * 10 : 0, 7)
    const blocking = !run && running && isBlitz(plan.defense) && time > 0.8
    const image = blocking ? us.pushUp[step.frame] : us[run && time > 0.1 && Math.abs(next.x - back.x) > 0.1 ? (next.x > back.x ? "right" : "left") : "up"][step.frame]
    // Low on a pass, so nobody downfield is hidden
    all.push({ z: back.z, draw: () => near(shot, back.z, () => drawPlayer(ctx, view, image, back.x, back.z, step.lift, run && phase !== "ready" ? undefined : CROUCH)) })
  }
  // The quarterback gets out of the way of the view as soon as the ball is gone.
  if (run && phase !== "ready" && (!carry || carry.elapsed < 0.15)) {
    const at = { x: 0, z: -QB_DEPTH }
    all.push({ z: at.z, draw: () => near(shot, at.z, () => {
      ctx.globalAlpha *= carry ? 1 - carry.elapsed / 0.15 : 1
      drawPlayer(ctx, view, us.up[0], at.x, at.z)
      if (!carry) drawBall(ctx, view, at.x - run.side * 0.5, 1.2, at.z, 0)
    }) })
  }
  return all
}

/** Fades someone in as the camera backs away from them. */
function near({ ctx, view }: Shot, z: number, draw: () => void) {
  ctx.globalAlpha = Math.max(0, Math.min(1, (z + view.behind - 1.8) / 1.5))
  if (ctx.globalAlpha > 0) draw()
  ctx.globalAlpha = 1
}

/** A ball in the air, or bouncing after a miss. */
function ballFigures({ ctx, view, play, clock, hands }: Shot): Figure[] {
  const { pass, result, carry } = play
  if (result?.outcome.kind === "fumbled") {
    // It pops out ahead of whoever had it, and bounces away. Drawn last, so the pile can't hide it.
    const age = Math.min(result.age, 1.2)
    const from = carry?.runner ?? { x: 0, z: -QB_DEPTH }
    const [x, z] = [from.x + 0.5 + age * 1.5, from.z + (following(play) ? 0.3 : 2.5) + age * 2]
    return [{ z: -99, draw: () => drawBall(ctx, view, x, 0.2 + Math.abs(Math.cos(age * 6)) * 1.5 * (1 - age / 1.2), z, clock) }]
  }
  if (!pass) return []
  if (!result) {
    const at = ballInFlight(pass.flight, play.time - pass.flight.thrownAt, hands!)
    if (!project(view, at.x, at.y, at.z).scale) return []
    drawRing(ctx, view, pass.flight.target)
    return [{ z: at.z, draw: () => drawBall(ctx, view, at.x, at.y, at.z, clock) }]
  }
  if (result.outcome.kind !== "incomplete") return []
  // A missed ball bounces and rolls instead of disappearing.
  const landing = landingOf(pass)
  const age = Math.min(result.age, 1.2)
  const height = pass.settled.at < pass.flight.time ? ballAt(pass.flight, pass.settled.at).y * Math.max(0, 1 - age * 3) : 0
  const bounce = Math.abs(Math.cos(age * 6)) * 1.3 * (1 - age / 1.2)
  const roll = (age * 2) / pass.flight.time
  const z = landing.z + roll
  return [{ z, draw: () => drawBall(ctx, view, landing.x + (landing.x * roll) / 20, 0.2 + Math.max(height, bounce), z, clock) }]
}

/** The receivers' numbers. Before the snap they match the routes on the play card. */
function drawNumbers({ ctx, view, phase, play, hold, top, receivers }: Shot): Bubble[] | null {
  if (play.run || (phase !== "ready" && (phase !== "live" || play.pass || play.carry))) return null
  const bubbles = placeBubbles(view, receivers, top)
  bubbles.forEach((bubble) => {
    const i = bubble.receiver
    const mine = hold?.receiver === i
    const bullet = mine && isBullet(play, hold.since)
    drawBubble(ctx, view, bubble, receivers[i], {
      charge: mine ? Math.min(1, (play.time - hold.since) / THROW.bulletHold) : 0,
      tint: phase === "ready" ? ROUTE_COLORS[i] : undefined,
      bullet,
      faded: hold !== null && !mine,
    })
  })
  return bubbles
}

/** A bar along the bottom, full at 1. middle is where it goes, as a share of the width. */
function drawBar(ctx: Ctx, { width, height }: View, bar: number, color: string, share: number, middle = 0.5) {
  const x = Math.round(width * middle - bar / 2)
  ctx.fillStyle = "#0d1020"
  ctx.fillRect(x - 2, height - 9, bar + 4, 7)
  ctx.fillStyle = color
  ctx.fillRect(x, height - 7, Math.floor(bar * share), 3)
}

function drawMeter(ctx: Ctx, view: View, play: LivePlay, flash: boolean) {
  if (play.carry) {
    // After a catch the runner is in the middle, and on a wide screen reaches all the way down.
    const aside = following(play) && view.width > view.height
    // On a run, how soon the next juke or spin is ready
    const ready = readyFor(play.carry)
    drawBar(ctx, view, Math.round(Math.min(80, view.width * 0.34)), flash ? "#ff4d5e" : ready >= 1 ? "#7fe9ff" : "#3a6f86", flash ? 1 : ready, aside ? 0.28 : 0.5)
  } else if (!play.pass && !play.run) {
    // How long until the sack
    const left = 1 - play.time / pocketOf(play)
    drawBar(ctx, view, Math.round(Math.min(120, view.width * 0.5)), left > 0.5 ? "#4ade80" : left > 0.25 ? "#ffd21f" : "#ff4d5e", left)
  }
}

function drawConfetti(ctx: Ctx, { width, height }: View, age: number) {
  const colors = ["#ffd21f", "#00c9ae", "#ffffff", "#e0245e"]
  for (let i = 0; i < 70; i++) {
    ctx.fillStyle = colors[i % 4]
    const fall = (age * (50 + (i % 7) * 12) + i * 31) % height
    ctx.fillRect(Math.round((i * 47 + Math.sin(age * 3 + i) * 6) % width), Math.round(fall), 3, 3)
  }
}

/** The dust from a juke after a catch, left behind where it started. */
function dustFigures({ ctx, view, scene, play, clock, calm }: Shot): Figure[] {
  const move = following(play) && !play.result ? play.carry!.move : null
  const juking = move?.kind === "juke"
  if (juking && !scene.juking) scene.dust = { x: play.carry!.runner.x, z: play.carry!.runner.z, side: move.side, at: clock }
  const cutIn = following(play) && !play.result ? play.carry!.cutIn : 0
  if (cutIn > scene.cutIn + 1) scene.dust = { x: play.carry!.runner.x, z: play.carry!.runner.z, side: play.carry!.runner.vx < 0 ? -1 : 1, at: clock }
  scene.cutIn = cutIn
  scene.juking = juking
  const { dust } = scene
  if (!play.caught || !dust || clock - dust.at > DUST) return []
  return [{ z: dust.z, draw: () => drawDust(ctx, view, dust, dust.side, calm ? 0.4 : (clock - dust.at) / DUST) }]
}

/** Arrows at the edge of the screen for chasers you can't see. */
function drawChasers({ ctx, view, top }: Shot, { runner, defenders, rushers, blockers }: Carry) {
  // The parts of the screen that players cover
  const boxes = [runner, ...defenders, ...rushers, ...blockers].flatMap(({ x, z }) => {
    const { x: middle, y, scale } = project(view, x, 0, z)
    return scale ? [{ left: middle - scale * 0.7, right: middle + scale * 0.7, top: y - scale * 2.4, bottom: y }] : []
  })
  const shown = (x: number, y: number) => boxes.some((box) => x > box.left - 10 && x < box.right + 10 && y > box.top - 10 && y < box.bottom + 10)
  const low = top + 20
  const high = view.height * 0.7
  for (const { x, z, dazed } of defenders) {
    const away = Math.hypot(x - runner.x, z - runner.z)
    if (dazed || away > CHASER) continue
    const at = project(view, x, 1, z)
    const share = 1 - away / CHASER // how close they are
    const edge = at.x < 0 ? 9 : view.width - 10
    const out = at.scale * 0.35 // past the edge by enough that nothing much of them shows
    if (!at.scale) drawArrow(ctx, view.width / 2 + Math.max(-0.2, Math.min(0.2, (x - runner.x) / 8)) * view.width, view.height - 18, "down", share)
    else if (at.x < -out || at.x > view.width + out) {
      // Level with them, or as near to it as leaves other players in view
      const level = Math.max(low, Math.min(high, at.y))
      const spots = Array.from({ length: Math.max(1, Math.floor((high - low) / 8) + 1) }, (_, i) => low + i * 8).sort((a, b) => Math.abs(a - level) - Math.abs(b - level))
      const y = [level, ...spots].find((spot) => !shown(edge, spot))
      if (y !== undefined) drawArrow(ctx, edge, y, at.x < 0 ? "left" : "right", share)
    }
  }
}

/** Draws everything, far to near. Returns where the receivers' numbers are, or null once they're gone. */
export function drawScene(ctx: Ctx, scene: Scene, art: Art, frame: Frame): Bubble[] | null {
  const { view, crowd } = scene
  const { phase, play, downs, clock, calm } = frame
  const seconds = Math.min(0.1, clock - scene.clock)
  scene.clock = clock
  const { pass, carry, result } = play
  const hold = phase === "live" && !pass ? frame.hold : null
  const time = play.time + (result ? Math.min(result.age, AFTER_CATCH) : 0)
  const running = phase === "live" || (result !== null && result.age < AFTER_CATCH)
  const shot: Shot = { ...frame, ...art, ...playersAt(play, time), ctx, view, scene, seconds, time, running, hold }

  const party = result?.touchdown || ((result?.outcome.kind === "complete" || result?.outcome.kind === "run") && result.outcome.yards >= 20)
  const shake = !calm && (result?.outcome.kind === "sack" || carry?.end === "tackled") && result && result.age < 0.35 ? Math.round(Math.sin(result.age * 80) * 4) : 0
  const still = view.yaw
  view.yaw += shake / view.focal
  if (carry?.move?.kind === "spin" && !following(play) && !calm) {
    const share = 1 - carry.move.left / carry.style.spin.lasts
    view.yaw += carry.move.side * share * Math.PI * 2
  }
  drawField(ctx, view, crowd[Math.floor(clock * (party ? 8 : 2)) % 2], { ballOn: downs.ballOn, toGo: downs.toGo })

  const figures = [...receiverFigures(shot), ...backfieldFigures(shot), ...defenderFigures(shot), ...linemanFigures(shot), ...ballFigures(shot), ...dustFigures(shot)]
  figures.sort((a, b) => b.z - a.z).forEach((figure) => figure.draw())
  const bubbles = drawNumbers(shot)

  // The hands draw back while a throw is held, and drop after it.
  const windUp = hold ? Math.min(1, (play.time - hold.since) / THROW.bulletHold) : 0
  const pull = pass ? Math.max(0, 1 - (time - pass.flight.thrownAt) / 0.18) : windUp
  const sway = phase === "live" ? Math.round(Math.sin(clock * (carry ? 20 : 10)) * (carry ? 4 : 1)) : 0
  if (!play.caught && !(play.run && phase !== "ready")) drawHands(ctx, view, pull, 0, !pass && result?.outcome.kind !== "fumbled", sway)
  view.yaw = still

  if (phase === "live") drawMeter(ctx, view, play, following(play) && clock - frame.refused < FLASH)
  if (phase === "live" && carry && following(play)) drawChasers(shot, carry)
  if (result?.touchdown) drawConfetti(ctx, view, result.age)
  return bubbles
}
