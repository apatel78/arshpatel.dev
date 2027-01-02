import { Body, Carry, fromBehind, readyFor, tacklerOf } from "@/lib/game/carry"
import { CATCH, CATCH_RUN, FIELD, HANDOFF, THROW, VIEW } from "@/lib/game/config"
import { defendersAt, isBlitz } from "@/lib/game/coverage"
import type { Downs } from "@/lib/game/downs"
import {
  ballInFlight,
  type Bubble,
  drawArms,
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
import { calledAt, handoffAt } from "@/lib/game/handoff"
import { backOn, following, hurriedBy, isBullet, landingOf, lineAt, type LivePlay, playersAt, pocketOf, type Result } from "@/lib/game/live-play"
import { AGAINST } from "@/lib/game/pocket"
import { playersOnPass, receiverAt } from "@/lib/game/routes"
import type { Phase } from "@/lib/game/quick-play"
import { type Facing, makeSheet, type Sheet, stepsAt, stride, TEAMS } from "@/lib/game/sprites"
import { ballAt, type Point } from "@/lib/game/throw"
import { QB_DEPTH, viewFor } from "@/lib/game/view"

// Draws one frame of the game: where the camera is, then everyone on the field.

type Ctx = CanvasRenderingContext2D

const KEY_TURN = 1.5 // radians a second
const AFTER_CATCH = 0.8 // seconds of running before the tackle
const CLOSE = 1.5 // yards from a runner's eyes to the ball in their hands
const FALLEN = 1.7 // yards up they are after a tackle with calm on, looking down at whoever made it
// Going down in a tackle or a sack: onto your back, or onto your face when it came from behind
const FALL = {
  lasts: 0.34, // seconds until you hit the ground
  eye: 0.75, // yards up your eyes are then
  tip: 0.17, // radians the view rolls to the side
  up: 0.2, // how far the horizon sinks as you look up, as a share of the screen
  down: 0.24, // and how far it climbs as you go face first
  hands: 0.09, // how far the hands drop, as a share of the screen
}

const BUMP = { quick: 12, x: 0.5, z: 0.25 } // how quickly the view catches up after one, and the most yards it can be behind
const TURNING = 5 // how quickly a runner's head turns, slow enough to stay steady

const FADE = 0.15 // seconds to go see-through, or back
const DUST = 0.45 // seconds it hangs in the air
const LEAN = 0.35 // how far a juke tips the runner over
const STAGGER = 0.3 // and how far a missed step tips a defender
const ARMS = 1.7 // yards between a runner and the ones they're holding off
const PILE = 2.3 // yards to each side of a tackle that everyone else clears
const FLASH = 0.25 // seconds the bar flashes when a move isn't ready
const CONTACT = 0.07 // seconds from the end of a run to the tackler landing on the runner

const SHAKE = 0.3 // seconds the view shakes after a hit, less and less
const CUT = 0.16 // seconds one view takes to fade into the next between plays
const HANDS = { lean: 0.7, juke: 7, dip: 5, quick: 18 } // game pixels they move for each yard a second sideways, across and down on a juke, and how quickly

const PARTY = { from: 0.5, arrive: 0.7, near: 3.4, apart: 1.5 } // seconds into a touchdown that teammates start coming and how long they take, and where they stop
const SPIKE = 0.55 // seconds into a touchdown that the ball is thrown down
const RETURN = { from: 0.35, speed: 6.5, yards: 11 } // an interception run back: when it starts, how fast, and how far before the play is over
const PEEK = { across: 1, along: 3.5, out: 0.75 } // yards apart that a defender counts as hidden by the receiver, and how far to the side he's drawn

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
  steps: Record<string, number> // how many steps each player has taken
  turned: Record<string, boolean> // who is running more sideways than up or down the field
  peeks: Record<number, number> // the side each defender hidden behind a receiver shows on
  hands: number // how far to the side a runner's hands are, in game pixels
  phase: Phase
  before: { picture: HTMLCanvasElement; at: number } | null // the view being faded out, and since when
  cutIn: number // the last frame's, to notice a sharp turn that fooled someone
}
export const makeScene = (width: number, height: number): Scene => ({
  view: makeView(width, height),
  crowd: makeCrowd(544, Math.round(height * 0.6)),
  clock: 0,
  solid: {},
  dust: null,
  steps: {},
  turned: {},
  peeks: {},
  hands: 0,
  phase: "title",
  before: null,
  juking: false,
  cutIn: 0,
})

/** Where the camera is heading. The view eases toward it. */
export interface Camera {
  back: number // yards behind the quarterback
  facing: number // where the head is turning to, in radians
  chase: { from: Pick<View, "x" | "behind" | "eye" | "yaw">; since: number; eye: number; yaw: number; lasts: number; bump: Point; last: Point | null } | null // moving into a receiver's or a back's eyes, and where the view was before
}

const mix = (from: number, to: number, share: number) => from + (to - from) * share

/** Seconds the view takes to reach a receiver this many yards away. */
const reaching = (away: number) => {
  const { least, most, near, far } = CATCH_RUN.handover
  return mix(least, most, Math.max(0, Math.min(1, (away - near) / (far - near))))
}

/** How fast the play goes: slowed while the camera is on its way to a receiver, then back to normal. */
export const paceOf = ({ caught, result }: LivePlay, { chase }: Camera) => {
  const share = Math.min(1, chase ? chase.since / chase.lasts : 0)
  return caught && !result ? mix(CATCH_RUN.slow, 1, share ** 2) : 1
}

/** After a catch, or on a handoff: moves into the runner's eyes, and looks where they're going. calm goes there at once, and look turns the head further. */
function becomeRunner(view: View, camera: Camera, runner: Point & { vx?: number; vz?: number }, eye: number, down: boolean, seconds: number, pace: number, calm: boolean, over: boolean, look = 0, lasts = reaching(Math.hypot(runner.x - view.x, CLOSE - runner.z - view.behind))) {
  camera.chase ??= { from: { x: view.x, behind: view.behind, eye: view.eye, yaw: view.yaw }, since: 0, eye, yaw: 0, lasts, bump: { x: 0, z: 0 }, last: null }
  const { chase } = camera
  chase.since += seconds
  chase.eye += ((down ? FALLEN : eye) - chase.eye) * (1 - Math.exp(-seconds * 14))
  chase.yaw += (lookAlong(runner.vx ?? 0) * 0.4 + look - chase.yaw) * (1 - Math.exp(-seconds * TURNING))
  const time = calm ? 1 : Math.min(1, chase.since / chase.lasts)
  const share = time * time * (3 - 2 * time)
  // Bumping into someone moves a runner at once. The view takes a moment to catch up, so it doesn't jolt.
  const { bump, last } = chase
  const ease = Math.exp(-seconds * BUMP.quick)
  const late = (behind: number, moved: number, speed: number, most: number) => Math.max(-most, Math.min(most, (behind + moved - speed * seconds * pace) * ease))
  chase.bump = last && !over && !calm ? { x: late(bump.x, runner.x - last.x, runner.vx ?? 0, BUMP.x), z: late(bump.z, runner.z - last.z, runner.vz ?? 0, BUMP.z) } : { x: bump.x * ease, z: bump.z * ease }
  chase.last = runner.vx === undefined ? null : { x: runner.x, z: runner.z }
  view.x = mix(chase.from.x, runner.x - chase.bump.x, share)
  view.behind = mix(chase.from.behind, CLOSE - runner.z + chase.bump.z, share)
  view.eye = mix(chase.from.eye, chase.eye, share)
  view.yaw = mix(chase.from.yaw, chase.yaw, share)
}

/** Whether this play put whoever has the ball on the ground. */
const isDown = ({ carry, result }: LivePlay) => result !== null && (carry?.end === "tackled" || (!carry && result.outcome.kind === "sack") || (!carry && result.outcome.kind === "fumbled"))

/** How far down they are, from 0 to 1: faster and faster, then a small bounce off the ground. */
function fallen(play: LivePlay) {
  if (!isDown(play)) return 0
  const { age } = play.result!
  if (age < FALL.lasts) return (age / FALL.lasts) ** 2
  const since = age - FALL.lasts
  return 1 - 0.14 * Math.abs(Math.sin(since * 13)) * Math.exp(-since * 7)
}

/** Rolls the whole picture around its middle, and brings it closer so the corners stay covered. */
function roll(ctx: Ctx, { width, height }: View, angle: number) {
  const size = Math.cos(angle) + Math.max(width / height, height / width) * Math.abs(Math.sin(angle))
  ctx.save()
  ctx.translate(width / 2, height / 2)
  ctx.rotate(angle)
  ctx.scale(size, size)
  ctx.drawImage(ctx.canvas, -width / 2, -height / 2)
  ctx.restore()
}

/** How far a runner's head turns toward where they're cutting. */
const lookAlong = (vx: number) => Math.max(-0.45, Math.min(0.45, vx * 0.05))

/** Whether the view is through the eyes of whoever has the ball, and no longer on its way there. */
const inside = (view: View, carry: Carry | null): carry is Carry => Boolean(carry && carry.runner.z + view.behind < CLOSE + 0.3)

/** Follows a runner, watches a thrown ball, or looks around. push is how hard the player turns, from -1 to 1. */
export function moveCamera(view: View, camera: Camera, { phase, play, clock, push, seconds, calm }: { phase: Phase; play: LivePlay; clock: number; push: number; seconds: number; calm: boolean }) {
  const { turn } = view
  const { pass, carry } = play
  const pace = paceOf(play, camera) * hurriedBy(play) // how far the runner has really come since the last frame
  const shape = viewFor(view.width / view.height)
  // With reduced motion the view stops with the play instead of gliding on.
  // Someone ruled down short of the goal line doesn't glide over it either.
  const glide = <T extends Parameters<typeof coast>[0]>(runner: T) => {
    if (calm) return runner
    const at = coast(runner, play.result)
    const short = play.result && !play.result.touchdown
    return { ...runner, ...at, z: short ? Math.min(at.z, Math.max(runner.z, play.goal - 1)) : at.z }
  }
  if (carry && play.caught) return becomeRunner(view, camera, glide(carry.runner), VIEW.receiver, carry.end === "tackled", seconds, pace, calm, carry.end !== null)
  // On a handoff it leaves the quarterback at the snap, so you're the back before the ball gets there.
  if (play.run && (phase === "live" || phase === "result")) {
    const back = carry ? glide(carry.runner) : backOn(play, play.time)!
    // Looking straight ahead, so forward is always up the screen. Only a called gap that would be off the side turns the head, just enough to see it.
    const angle = Math.atan2(calledAt(play.run, play.plan) - back.x, CLOSE - back.z)
    const seen = Math.atan(view.width / 2 / view.focal) * 0.8
    const look = Math.sign(angle) * Math.max(0, Math.abs(angle) - seen) * Math.min(1, Math.max(0, (-0.5 - back.z) / 2))
    return becomeRunner(view, camera, back, VIEW.runner, carry?.end === "tackled", seconds, pace, calm, Boolean(carry?.end), look, Math.min(0.5, handoffAt(play.run)))
  }
  camera.chase = null
  // On a run the camera goes with the runner, and closes in if it started further back.
  if (carry) {
    const at = glide(carry.runner)
    view.x = at.x
    camera.back += (Math.min(camera.back, CLOSE) - camera.back) * (1 - Math.exp(-seconds * 5))
    view.behind = camera.back - at.z
    camera.facing = lookAlong(carry.runner.vx)
  } else {
    // A sack brings the view in to where the quarterback goes down.
    camera.back = isDown(play) ? camera.back + (CLOSE - camera.back) * (1 - Math.exp(-seconds * 10)) : shape.back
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
  view.eye += ((pass ? VIEW.watch : (isDown(play) ? FALLEN : shape.eye)) - view.eye) * (1 - Math.exp(-seconds * (pass ? 4 : 14)))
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

/** The next moment of someone's running, at this speed in yards a second. Call it once a frame for each player. */
function pace({ scene, seconds }: Shot, name: string, speed: number) {
  // Everyone starts on a different foot
  scene.steps[name] = (scene.steps[name] ?? [...name].reduce((sum, letter) => sum + letter.charCodeAt(0) * 1.7, 0)) + stepsAt(speed) * seconds
  return speed < 0.8 ? { frame: 0 as const, lift: 0 } : stride(scene.steps[name])
}

/** How someone moving from one spot to another a tenth of a second later is running. */
const gait = (shot: Shot, from: Point, to: Point, name: string) => pace(shot, name, shot.running ? Math.hypot(to.x - from.x, to.z - from.z) * 10 : 0)

/** Whether someone moving this way shows their side. Once turned they need to straighten up more to turn back, so they never flicker between the two. */
function sideways({ scene }: Shot, name: string, across: number, along: number) {
  return (scene.turned[name] = Math.abs(across) > Math.abs(along) * (scene.turned[name] ? 1 : 1.3))
}

const facing = (shot: Shot, name: string, from: Point, to: Point, still: Facing): Facing =>
  !shot.running || !sideways(shot, name, to.x - from.x, to.z - from.z) ? still : to.x > from.x ? "right" : "left"

/** Where a body is, or where it slows to a stop after the play is over. */
function coast({ x, z, vx, vz }: Body, result: Result | null) {
  const more = result ? (1 - Math.exp(-result.age * 5)) / 5 : 0
  const speed = Math.hypot(vx, vz) * (result ? Math.exp(-result.age * 5) : 1)
  return { x: x + vx * more, z: z + vz * more, speed }
}

/** Fades someone so close to a runner's eyes that they'd fill the screen. */
const seeThrough = ({ ctx, view, play, scene, seconds }: Shot, name: string, { z }: Point, draw: () => void) => () => {
  // Once the play is over, nobody that close is worth seeing.
  const goal = !play.carry || z + view.behind >= (play.result ? 2.2 : 1.7) ? 1 : play.result ? 0 : 0.4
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
  const { ctx, view, play, calm } = shot
  const name = `${sheet === shot.us ? "us" : "them"} ${i}`
  const at = clear(play, coast(body, play.result))
  const step = pace(shot, name, blocking ? 2 : at.speed)
  const side = at.speed > 1 && sideways(shot, name, body.vx, body.vz)
  const images = blocking ? (still === "up" ? sheet.pushUp : sheet.pushDown) : sheet[side ? (body.vx > 0 ? "right" : "left") : still]
  // Off balance after a juke, a sharp turn or a shove
  const stagger = body.dazed && !calm && !play.result ? (body.x < play.carry!.runner.x ? STAGGER : -STAGGER) : 0
  const draw = () => (body.down ? drawTackled(ctx, view, sheet.left[1], at.x, at.z) : tipped(ctx, view, at, stagger, () => drawPlayer(ctx, view, images[step.frame], at.x, at.z, step.lift)))
  return { z: at.z, draw: seeThrough(shot, name, at, draw) }
}

/** He dives at the runner, wherever the runner slides to. From in front he ends up on the grass just ahead, and from behind you never see him. */
function tackleFigure({ ctx, view, them, play }: Shot, body: Body, runner: Body): Figure {
  const to = coast(runner, play.result)
  const share = Math.min(1, play.result!.age / CONTACT)
  const side = body.x < runner.x ? -1 : 1
  const ahead = body.z > runner.z - 0.3
  const x = mix(body.x, to.x + side * 0.7, share)
  const z = mix(body.z, to.z + (ahead ? 2.4 : -0.3), share)
  if (!ahead && inside(view, play.carry)) return { z, draw: () => {} }
  return {
    z,
    draw: () => {
      // He starts right in the runner's face, so he's a little see-through until he lands, instead of filling the screen.
      if (inside(view, play.carry)) ctx.globalAlpha = mix(0.6, 1, share)
      drawTackled(ctx, view, side < 0 ? them.right[1] : them.left[1], x, z, (1 - share) * 0.9)
      ctx.globalAlpha = 1
    },
  }
}

/** Whoever has the ball, seen from behind until the view has moved into their eyes. */
function runnerFigure(shot: Shot, carry: Carry): Figure {
  const { ctx, view, us, play, clock, calm } = shot
  const { runner, move, end, style } = carry
  const { result } = play
  const { x, z, speed } = coast(runner, result)
  const age = result?.age ?? 0
  const down = end === "tackled" && age >= CONTACT
  const party = result?.touchdown && age > 0.6
  const jump = party ? Math.abs(Math.sin(clock * 7)) * 1.2 : 0
  const step = party ? { frame: 0 as const, lift: 0 } : pace(shot, "runner", speed)
  const turn = move?.kind === "spin" ? Math.floor((1 - move.left / style.spin.lasts) * 4) : 0
  const juke = move?.kind === "juke" && !result
  const fending = !move && [...carry.defenders, ...carry.rushers].some((body) => holdsOff(carry, body))
  const facing: Facing = party ? "down" : juke ? (move.side > 0 ? "right" : "left") : (["up", "right", "down", "left"] as const)[(turn * (move?.side ?? 1) + 4) % 4]
  return {
    z: z - 0.1,
    draw: () => near(shot, z, () => {
      if (inside(view, carry)) return
      if (!result) drawRing(ctx, view, { x, z }, "#ffd21f", 0.8, true)
      if (down) drawTackled(ctx, view, us.right[1], x, z)
      else {
        // Tips over toward the cut, with the feet staying where they are
        const lean = juke && !calm ? -move.side * LEAN * Math.sin((1 - move.left / style.juke.lasts) * Math.PI) : 0
        const image = fending ? us.pushUp[step.frame] : us[facing][step.frame]
        tipped(ctx, view, { x, z }, lean, () => drawPlayer(ctx, view, image, x, z, jump + step.lift))
      }
      if (result?.outcome.kind !== "fumbled") drawBall(ctx, view, x + (down ? 0.6 : 0.5), party ? 3.1 + jump : down ? 0.4 : 1.15 + step.lift, z, 0)
    }),
  }
}

/** Teammates run up to whoever scored and jump around them, in front where they can be seen. */
function partyFigures(shot: Shot, { runner, blockers }: Carry): Figure[] {
  const { ctx, view, us, play, clock, calm } = shot
  const { age } = play.result!
  const me = coast(runner, play.result)
  const friends = [...blockers].sort((a, b) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z)).slice(0, 4)
  return friends.map((friend, i) => {
    const share = Math.min(1, Math.max(0, age - PARTY.from) / PARTY.arrive)
    // Whoever was far behind comes in from just off to the side.
    const side = i % 2 ? 1 : -1
    const from = { x: me.x + side * 7, z: me.z + PARTY.near + 1 }
    const to = { x: me.x + side * PARTY.apart * (i < 2 ? 0.75 : 1.9), z: me.z + PARTY.near + (i < 2 ? 0 : 0.9) }
    const x = mix(from.x, to.x, share)
    const z = mix(from.z, to.z, share)
    const there = share === 1
    const step = pace(shot, `friend ${i}`, there ? 0 : 6)
    const jump = there && !calm ? Math.abs(Math.sin(clock * 7 + i * 1.3)) * 0.9 : 0
    return { z, draw: () => share > 0 && drawPlayer(ctx, view, there ? us.pushDown[0] : us[side < 0 ? "right" : "left"][step.frame], x, z, jump + step.lift) }
  })
}

function receiverFigures(shot: Shot): Figure[] {
  const { ctx, view, us, play, clock, time } = shot
  const { plan, goal, result, carry } = play
  if (carry && following(play)) {
    const others = carry.blockers.filter(({ free }) => free)
    if (result?.touchdown) return [runnerFigure(shot, carry), ...partyFigures(shot, carry)]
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
            const step = pace(shot, `us ${i}`, share === 1 ? 0 : 6)
            drawPlayer(ctx, view, share === 1 ? us.down[0] : us.up[step.frame], x, z, jump + step.lift)
          }
          // Held overhead after a touchdown, otherwise tucked under an arm
          const height = result.touchdown && share === 1 ? 3.1 + jump : share === 1 ? 0.4 : 1.1
          drawBall(ctx, view, x + 0.6, height, z, 0)
        },
      }
    }
    const ahead = play.run ? playersAt(play, time + 0.1).receivers[i] : receiverAt(plan.receivers[i], time + 0.1)
    const step = gait(shot, spot, ahead, `us ${i}`)
    // Coming back for the ball, or stopped and waiting for it, they face the quarterback.
    const back = time > 0.5 && ahead.z - spot.z < 0.02 && Math.abs(ahead.x - spot.x) < 0.3
    return { z: spot.z, draw: () => drawPlayer(ctx, view, us[facing(shot, `us ${i}`, spot, ahead, back ? "down" : "up")][step.frame], spot.x, spot.z, step.lift) }
  })
}

/** A defender hidden behind a receiver is drawn a little to the side, so he can always be seen. Where he really is doesn't change. */
function peeking({ view, play, receivers, scene }: Shot, { x, z }: Point, i: number): Point {
  if (play.carry || play.result) return { x, z }
  // Both seen from the camera, as if the receiver were as far away as the defender
  const across = (at: Point) => ((at.x - view.x) * (z + view.behind)) / Math.max(1, at.z + view.behind)
  const hider = receivers.find((at) => z > at.z && z - at.z < PEEK.along && Math.abs(x - across(at)) < PEEK.across)
  if (!hider) {
    delete scene.peeks[i]
    return { x, z }
  }
  const off = x - across(hider)
  // Toward the middle when he's right behind, and always to the same side until he's seen. The closer he is to showing anyway, the less he moves.
  const side = (scene.peeks[i] ??= Math.abs(off) > 0.15 ? Math.sign(off) : -Math.sign(hider.x) || 1)
  const near = 1 - (z - hider.z) / PEEK.along
  return { x: x + side * PEEK.out * (1 - Math.abs(off) / PEEK.across) * Math.min(1, near * 3), z }
}

/** Marks the defender who spoiled a throw once it's over, so it's clear where he came from. */
function drawSpoiler({ ctx, view, play, defenders }: Shot) {
  const spoiled = play.pass?.settled.spoiled
  if (!play.result || !spoiled || play.result.defender >= 0) return
  const { x, z } = defenders[spoiled.defender]
  const head = project(view, x, 2.3, z)
  if (head.scale) drawArrow(ctx, head.x, head.y - 6, "down", 0.5)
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
    let spot = peeking(shot, covering, i)
    let back = false // running an interception back
    let dive = 0 // the tackle, from leaving the ground to landing
    if (chase && i === chaser && gaps[i] < 9) {
      const pick = result!.defender >= 0
      const share = Math.min(1, result!.age / (pick ? 0.15 : AFTER_CATCH))
      const yards = result!.outcome.kind === "complete" ? result!.outcome.yards : chase.z
      const goalSpot = pick ? chase : { x: chase.x + 0.7, z: Math.max(chase.z, yards) + 0.3 }
      if (!pick) dive = Math.max(0, (share - 0.8) / 0.2)
      spot = { x: spot.x + (goalSpot.x - spot.x) * share, z: spot.z + (goalSpot.z - spot.z) * share }
      if (pick) {
        const run = Math.min(RETURN.yards, Math.max(0, result!.age - RETURN.from) * RETURN.speed)
        back = run > 0 && run < RETURN.yards
        // Toward the closer sideline, where there's room
        spot = { x: spot.x + Math.sign(spot.x || 1) * run * 0.3, z: spot.z - run }
      }
    }
    const still = time < 0.5 || (carry && carry.elapsed >= carry.notice[i]) || plan.defense.jobs[i].kind === "rush" ? "down" : "up"
    const step = back ? pace(shot, `them ${i + 3}`, RETURN.speed) : gait(shot, covering, later[i], `them ${i + 3}`)
    return {
      z: spot.z,
      draw: () => {
        if (carry?.defenders[i].down) drawTackled(ctx, view, them.left[1], spot.x, spot.z)
        else if (dive > 0) drawTackled(ctx, view, them.left[1], spot.x, spot.z, (1 - dive) * 0.9)
        else if (back) drawPlayer(ctx, view, them.down[step.frame], spot.x, spot.z, step.lift)
        else drawPlayer(ctx, view, them[facing(shot, `them ${i + 3}`, spot, later[i], still)][step.frame], spot.x, spot.z, step.lift)
        if (result?.defender === i) drawBall(ctx, view, spot.x + 0.6, 1.1, spot.z, 0)
      },
    }
  })
}

function linemanFigures(shot: Shot): Figure[] {
  const { ctx, view, us, them, play, time, running } = shot
  const { carry } = play
  const pocketed = lineAt(play, time)
  const tackler = carry && following(play) && play.result ? tacklerOf(carry) : null
  const line = carry ? { ...pocketed, blockers: carry.blockers.filter(({ free }) => !free), rushers: carry.rushers, free: carry.shed.includes(0) ? 1 : 0 } : pocketed
  const rise = Math.min(1, play.time / 0.25)
  const tall = STANCE + (CROUCH - STANCE) * rise
  const lineman = (sheet: Sheet, facing: "up" | "down", { x, z }: Point, i: number, grow: number, loose: boolean): Figure => {
    // Short, choppy steps while locked up, and a full stride once free
    const step = pace(shot, `line ${i}`, running ? (loose ? 6 : 2) : 0)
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
    const step = gait(shot, back, next, "back")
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
      if (carry) return
      // A toss flies out to the back.
      const flown = run.kind === "toss" && back ? Math.max(0, 1 - (handoffAt(run) - time) / HANDOFF.toss) : 0
      const from = at.x - run.side * 0.5
      drawBall(ctx, view, from + ((back?.x ?? 0) - from) * flown, 1.2 + Math.sin(flown * Math.PI) * 0.7, at.z + ((back?.z ?? 0) - at.z) * flown, flown ? clock : 0)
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
    const from = carry ? coast(carry.runner, result) : { x: 0, z: -QB_DEPTH }
    const [x, z] = [from.x + 0.5 + age * 1.5, from.z + (following(play) ? 0.3 : 2.5) + age * 2]
    return [{ z: -99, draw: () => drawBall(ctx, view, x, 0.2 + Math.abs(Math.cos(age * 6)) * 1.5 * (1 - age / 1.2), z, clock) }]
  }
  if (result?.touchdown && carry && following(play) && result.age > SPIKE) {
    // Thrown down in the end zone. It bounces up once, high.
    const age = result.age - SPIKE
    const at = coast(carry.runner, result)
    const fall = 0.18
    const height = age < fall ? 2.2 * (1 - age / fall) : Math.abs(Math.sin(((age - fall) / 0.9) * Math.PI)) * 2.6 * Math.exp(-(age - fall) * 0.9)
    return [{ z: -99, draw: () => drawBall(ctx, view, at.x + 0.15 + age * 0.3, 0.2 + height, at.z + 1.6 + age * 0.5, clock) }]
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

/** A bar along the bottom, full at 1. */
function drawBar(ctx: Ctx, { width, height }: View, bar: number, color: string, share: number) {
  const x = Math.round(width / 2 - bar / 2)
  ctx.fillStyle = "#0d1020"
  ctx.fillRect(x - 2, height - 9, bar + 4, 7)
  ctx.fillStyle = color
  ctx.fillRect(x, height - 7, Math.floor(bar * share), 3)
}

function drawMeter(ctx: Ctx, view: View, play: LivePlay, flash: boolean) {
  if (play.carry) {
    // On a run, how soon the next juke or spin is ready
    const ready = readyFor(play.carry)
    drawBar(ctx, view, Math.round(Math.min(80, view.width * 0.34)), flash ? "#ff4d5e" : ready >= 1 ? "#7fe9ff" : "#3a6f86", flash ? 1 : ready)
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
    const near = away <= (z < runner.z ? CATCH_RUN.whiff.behind : CATCH_RUN.whiff.near)
    const edge = at.x < 0 ? 9 : view.width - 10
    const out = at.scale * 0.35 // past the edge by enough that nothing much of them shows
    if (!at.scale) drawArrow(ctx, view.width / 2 + Math.max(-0.2, Math.min(0.2, (x - runner.x) / 8)) * view.width, view.height - 36, "down", share, near) // above the hands and the buttons
    else if (at.x < -out || at.x > view.width + out) {
      // Level with them, or as near to it as leaves other players in view
      const level = Math.max(low, Math.min(high, at.y))
      const spots = Array.from({ length: Math.max(1, Math.floor((high - low) / 8) + 1) }, (_, i) => low + i * 8).sort((a, b) => Math.abs(a - level) - Math.abs(b - level))
      const y = [level, ...spots].find((spot) => !shown(edge, spot))
      if (y !== undefined) drawArrow(ctx, edge, y, at.x < 0 ? "left" : "right", share, near)
    }
  }
}

/** Draws everything, far to near. Returns where the receivers' numbers are, or null once they're gone. */
export function drawScene(ctx: Ctx, scene: Scene, art: Art, frame: Frame): Bubble[] | null {
  const { view, crowd } = scene
  const { phase, play, downs, clock, calm } = frame
  const seconds = Math.min(0.1, clock - scene.clock)
  scene.clock = clock
  // Between plays the old view fades into the new one instead of jumping to it.
  if (phase !== scene.phase) {
    if (phase === "huddle" || (phase === "ready" && scene.phase === "huddle")) {
      const picture = scene.before?.picture ?? document.createElement("canvas")
      picture.width = ctx.canvas.width
      picture.height = ctx.canvas.height
      picture.getContext("2d")!.drawImage(ctx.canvas, 0, 0)
      scene.before = { picture, at: clock }
    }
    if (phase === "huddle") Object.assign(scene, { solid: {}, steps: {}, turned: {}, peeks: {}, hands: 0 }) // everyone starts fresh
    scene.phase = phase
  }
  const { pass, carry, result } = play
  const hold = phase === "live" && !pass ? frame.hold : null
  const time = play.time + (result ? Math.min(result.age, AFTER_CATCH) : 0)
  const running = phase === "live" || (result !== null && result.age < AFTER_CATCH)
  const shot: Shot = { ...frame, ...art, ...playersAt(play, time), ctx, view, scene, seconds, time, running, hold }

  const party = result?.touchdown || ((result?.outcome.kind === "complete" || result?.outcome.kind === "run") && result.outcome.yards >= 20)
  const shake = !calm && (result?.outcome.kind === "sack" || carry?.end === "tackled") && result && result.age < SHAKE ? Math.sin(result.age * 80) * 5 * (1 - result.age / SHAKE) ** 2 : 0
  const still = view.yaw
  view.yaw += shake / view.focal
  const down = calm ? 0 : fallen(play)
  const { eye, horizon } = view
  const face = Boolean(carry && fromBehind(carry))
  if (down) {
    view.eye = mix(eye, FALL.eye, down)
    view.horizon = Math.round(horizon + view.height * (face ? -FALL.down : FALL.up) * down)
  }
  if (carry?.move?.kind === "spin" && inside(view, carry) && !calm) {
    const share = 1 - carry.move.left / carry.style.spin.lasts
    view.yaw += carry.move.side * share * Math.PI * 2
  }
  drawField(ctx, view, crowd[Math.floor(clock * (party ? 8 : 2)) % 2], { ballOn: downs.ballOn, toGo: downs.toGo })

  // While a play is being picked the field is empty, so nothing gives the defense away.
  const huddle = phase === "huddle"
  const figures = huddle ? [] : [...receiverFigures(shot), ...backfieldFigures(shot), ...defenderFigures(shot), ...linemanFigures(shot), ...ballFigures(shot), ...dustFigures(shot)]
  figures.sort((a, b) => b.z - a.z).forEach((figure) => figure.draw())
  const bubbles = drawNumbers(shot)
  drawSpoiler(shot)

  // The hands draw back while a throw is held, and drop after it.
  const windUp = hold ? Math.min(1, (play.time - hold.since) / THROW.bulletHold) : 0
  const pull = pass ? Math.max(0, 1 - (time - pass.flight.thrownAt) / 0.18) : windUp
  // On a run they pump in time with the steps, and go with a cut before the rest of you.
  const pump = carry && phase === "live" ? Math.min(1, Math.hypot(carry.runner.vx, carry.runner.vz) / 5) * Math.sin((scene.steps.runner ?? 0) * Math.PI * 0.5) * 4 : 0
  const juke = carry?.move?.kind === "juke" && !result ? carry.move : null
  const cut = juke ? juke.left / carry!.style.juke.lasts : 0
  const across = carry && !result ? carry.runner.vx * HANDS.lean + (juke?.side ?? 0) * HANDS.juke * cut : 0
  scene.hands += (across - scene.hands) * (1 - Math.exp(-seconds * HANDS.quick))
  const sway = calm ? 0 : carry ? pump + HANDS.dip * cut : phase === "live" ? Math.sin(clock * 10) : 0
  // After a touchdown the ball goes up, then down hard, and the hands stay up with the others.
  const spiked = Boolean(result?.touchdown && following(play) && result.age > SPIKE)
  const cheer = result?.touchdown && following(play) ? -view.height * 0.1 * Math.min(1, result.age / 0.3) * (calm || !spiked ? 1 : 0.7 + 0.3 * Math.sin(clock * 7)) : 0
  const fall = isDown(play) ? Math.round(Math.min(1, result!.age / 0.2) * view.height * FALL.hands) : 0
  if (!huddle && (following(play) ? inside(view, carry) : !(play.run && phase !== "ready"))) drawHands(ctx, view, carry ? 0 : pull, 0, (!pass || play.caught !== null) && result?.outcome.kind !== "fumbled" && !spiked, sway + fall + cheer, calm ? 0 : scene.hands)
  // Tackled from behind, all you see is his arms.
  if (face && carry?.end === "tackled" && inside(view, carry) && !calm) drawArms(ctx, view, Math.min(1, result!.age / 0.16))
  view.yaw = still
  if (down) {
    Object.assign(view, { eye, horizon })
    const tackler = carry && tacklerOf(carry)
    roll(ctx, view, (tackler && tackler.x > carry.runner.x ? -1 : 1) * FALL.tip * down)
  }

  if (phase === "live") drawMeter(ctx, view, play, following(play) && clock - frame.refused < FLASH)
  if (phase === "live" && carry) drawChasers(shot, carry)
  if (result?.touchdown) drawConfetti(ctx, view, result.age)
  const faded = scene.before ? (clock - scene.before.at) / CUT : 1
  if (faded < 1) {
    ctx.globalAlpha = 1 - faded
    ctx.drawImage(scene.before!.picture, 0, 0)
    ctx.globalAlpha = 1
  }
  return bubbles
}
