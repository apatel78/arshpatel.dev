import type { Move } from "./carry"
import { FIELD, type Mode } from "./config"
import { applyPlay, newRun, type Run, tick } from "./drive"
import type { Spot } from "./field-art"
import { planRun, runAt } from "./handoff"
import type { Played } from "./leaderboard"
import { canAct, dodge, following, hurriedBy, isBullet, linedUp, type LivePlay, luckOf, newPlay, type Result, scramble, SETTLE, stepPlay, throwBall } from "./live-play"
import { choicesFor, flip as flipCall, type PlayCall } from "./play-menu"
import { playAt, setUp, tryDefenses } from "./playcall"
import { clockOf, resultNote, resultText, spotOf, statsOf } from "./result-text"
import type { Plan } from "./routes"
import { type Caught, expectsHandoff, expectsRun, remember, rememberHandoff, rememberRun, watched } from "./scout"
import { roarFor, type SoundName, soundsOf } from "./sound"
import type { Point } from "./throw"

// One game against the clock: picking a play, the snap, the play itself, the result, and the next down.
// Nothing here draws, listens for keys or knows about React. The screen passes in what the player's hands
// are doing and where the camera is, calls frame() for every moment, and shows what hud() says.

export type Phase = "title" | "huddle" | "ready" | "live" | "result" | "over"

/** What the player's hands are doing. */
export interface Hands {
  steering: () => Point
  hold: () => { receiver: number; since: number } | null // a number being held
  drop: () => void // forgets that number
  resting: () => boolean // whether a finger from before the catch hasn't moved yet
  letGo: (steering?: boolean) => void
  takeOver: () => void // a finger that's already down steers
  forgetKeys: () => void // keys held for looking around don't steer
  useKeys: () => void // now they do
  reset: () => void // a new play
}

/** Where the game is being watched from. */
export interface Eyes {
  spread: () => number | null // how wide the field looks, or null before there is a screen
  pace: (play: LivePlay) => number // slower while the view moves to a receiver
  ahead: () => void // looks straight ahead again
  ball: () => Spot // where the quarterback's hands are
}

/** What to do when something happens. */
export interface Events {
  changed: () => void // what hud() says is different now
  over: (run: Run) => void // the clock ran out
  sound: (name: SoundName) => void
  roar: (loud: number) => void
}

/** What the player should know right now. */
export type Tip = "" | "Let go, then drag to run" | "Let go to throw" | "NOBODY CLOSE" | "TOO EARLY" | "READ IT!" | `Look for ${number} first`
/** Whether a tip is about a juke or a spin that didn't work. */
export const missed = (tip: Tip) => tip === "NOBODY CLOSE" || tip === "TOO EARLY" || tip === "READ IT!"

const AHEAD = 2 // milliseconds of each frame for drawing up the plays on offer
const STRAY = 0.25 // seconds after a play is offered or picked that a second tap doesn't count
const EARLY = 0.35 // seconds before a juke or a spin is ready that pressing it still counts, as soon as it is
const KEPT = 0.4 // seconds into a run that a key still held from looking around starts to steer
const HINTS = 3 // runs after a catch that show how to steer
const UNSEEN = 1 // seconds the tip about a receiver off the screen stays up

// Seconds a result stays up, and how long before a tap can skip it
const SHOWN = { usual: [1.6, 0.7], intercepted: [2.2, 0.7], touchdown: [2.8, 1.4] }

/** A defense being picked, and the plan once it is. */
interface Draft {
  steps: ReturnType<typeof tryDefenses>
  plan: Plan | null
}

/** Takes the next step. */
function work(draft: Draft) {
  const { done, value } = draft.steps.next()
  if (done) draft.plan = value
}

/** A simple lineup for the title and final screens, and for the camera while the field is empty. */
const standIn = (spread: number) => newPlay({ plan: setUp(0, "man", 0, { spread }), goal: FIELD.length, breaker: 0, spy: false, luck: 0 })

/** What one game keeps track of. It all starts over at the kickoff, except what's marked as staying. */
const fresh = (mode: Mode, seed: number) => ({
  mode,
  seed, // a new one each game, so no two are alike
  run: newRun(),
  count: 0, // plays so far
  plays: [] as Played[], // what happened on each play, for the leaderboard
  // What the defense has learned in this game
  tape: [] as Caught[],
  ground: [] as boolean[], // whether each of the last few plays was a handoff
  legs: [] as boolean[], // whether each of the last few plays was a good scramble
})

export type Game = ReturnType<typeof quickPlay>

export function quickPlay(hands: Hands, eyes: Eyes, { changed, over, sound, roar }: Events) {
  const now = {
    ...fresh("easy", 0),
    phase: "title" as Phase,
    clock: 0, // since the game opened, for animation. Stays
    runs: 0, // after a catch, since the game opened. Stays
    play: null as LivePlay | null, // lined up before the snap, and kept until the result has been seen
    real: null as LivePlay | null, // the lineup for the play that was picked, and not just a stand-in
    lineup: "", // what that play was lined up for
    mapped: null as LivePlay | null, // the play whose defense is on the card
    ball: null as Spot | null, // where the ball was thrown from
    choices: [] as PlayCall[], // the plays to pick from
    call: null as PlayCall | null, // the one that was picked
    aimed: 0, // the one Space picks
    changed: false, // whether it was changed at the line, which works once a down
    since: 0, // when the plays were offered, or one was picked
    tip: "" as Tip,
    unseen: null as { receiver: number; at: number } | null, // a throw to someone off the screen
    heard: null as LivePlay | null, // the last moment of the play that has been turned into sound
    shownClock: 0, // while it runs down
    spot: 0, // the yard line on the scoreboard
    early: null as { kind: Move; at: number } | null, // a juke or a spin pressed just before it was ready
    queued: null as { receiver: number; bullet: boolean } | "run" | null, // a throw or a scramble pressed just before it could start
    skip: false, // a tap that came before the result had been seen
    refused: -9, // when a juke or a spin was last pressed too soon
  }
  const drafts = new Map<string, Draft>() // the plays on offer, with a defense being picked for each

  const crowding = () => expectsHandoff(now.ground, now.mode)
  /** Receivers a hard defense has learned to take away on this pass. */
  const watching = (call: PlayCall | null) => (now.mode === "hard" && call?.kind === "pass" ? watched(now.tape, call.play) : [])

  /** Everything the screens around the field show. */
  function hud() {
    const { phase, run, play, call, mode, tip } = now
    const result = play?.result
    // The scoreboard shows the result right away, while the field waits for the next play.
    const after = result ? applyPlay(run, result.outcome) : run
    return {
      phase,
      played: mode,
      run: after,
      play: now.count,
      stats: statsOf(now.plays),
      call,
      choices: now.choices,
      aimed: now.aimed,
      changed: now.changed,
      dots: mode === "easy" && play && call && (phase === "ready" || phase === "live") ? linedUp(play) : [],
      crowd: mode === "easy" && crowding(), // on hard, nobody warns you
      fined: after.score < run.score,
      ...clockOf(run, play),
      ballOn: phase === "live" ? spotOf(now) : after.ballOn,
      carrying: Boolean(play?.carry),
      catching: Boolean(play?.caught),
      thrown: Boolean(play?.pass),
      hint: !play || !following(play) || now.runs <= HINTS,
      tip,
      text: result ? resultText(result) : "",
      good: Boolean(result && result.outcome.kind !== "fumbled" && "yards" in result.outcome && result.outcome.yards > 0),
      note: result ? resultNote(run, after, play, mode) : "",
    }
  }

  function kickOff(mode: Mode, seed: number) {
    roar(0.5)
    Object.assign(now, fresh(mode, seed))
    huddle()
  }

  /** Back to the start screen. */
  function stop() {
    Object.assign(now, { phase: "title", play: null, call: null, choices: [] })
    changed()
  }

  /** Offers three plays for the next down. */
  function huddle() {
    Object.assign(now, { phase: "huddle", play: null, call: null, aimed: 0, changed: false, since: now.clock, choices: choicesFor(now.seed, now.count, now.run, now.run.secondsLeft) })
    drafts.clear()
    eyes.ahead()
    changed()
  }

  /** Turns all three plays around. */
  function flip() {
    if (now.phase !== "huddle") return
    now.choices = now.choices.map(flipCall)
    sound("click")
    changed()
  }

  function aim(i: number) {
    now.aimed = i
    changed()
  }

  /** Lines up in one of them. -1 is the highlighted one. */
  function pick(i: number) {
    if (now.phase !== "huddle" || now.clock - now.since < STRAY) return
    Object.assign(now, { phase: "ready", call: now.choices[i < 0 ? now.aimed : i], since: now.clock })
    if (eyes.spread() !== null) now.play = now.mapped = lineUp()
    sound("click")
    changed()
  }

  /** What a play is lined up for. */
  const lineupOf = (call: PlayCall | null) => `${now.seed} ${now.count} ${eyes.spread()} ${FIELD.length - now.run.ballOn} ${JSON.stringify(call)}`

  /** A play being drawn up. Finding a fair defense is slow, so it's done in small steps, and only once a down. */
  function draftOf(call: PlayCall | null): Draft {
    const { mode, seed, count, run } = now
    const key = lineupOf(call)
    let draft = drafts.get(key)
    if (!draft) {
      const maxZ = FIELD.length - run.ballOn + FIELD.endZone - 1
      draft = { steps: tryDefenses(call?.kind === "pass" ? call.play : playAt(seed, count), seed + count, { spread: eyes.spread()!, maxZ, mode, watch: watching(call), crowded: crowding() }), plan: null }
      drafts.set(key, draft)
    }
    return draft
  }

  /** The play about to be run. Drawn up again if the screen changes shape before the snap. */
  function lineUp(): LivePlay {
    if (now.phase === "live" || now.phase === "result") return now.play!
    const call = now.call ?? now.choices[now.aimed] ?? null
    const lineup = lineupOf(call)
    if (now.lineup !== lineup) Object.assign(now, { lineup, play: null })
    if (now.play && (now.play === now.real || now.phase !== "ready")) return now.play
    if (now.phase !== "ready") return (now.play = standIn(eyes.spread()!))
    const { seed, count, run } = now
    const draft = draftOf(call)
    while (!draft.plan) work(draft)
    const { plan } = draft
    const back = call?.kind === "run" ? call.run : runAt(seed, count)
    const luck = luckOf(seed, count)
    return (now.play = now.real = newPlay({
      plan,
      goal: FIELD.length - run.ballOn,
      breaker: luck % 4,
      spy: now.mode === "hard" && expectsRun(now.legs),
      luck,
      back,
      run: call?.kind === "run" ? planRun(back, plan, luck, crowding()) : null,
    }))
  }

  /** Draws up the plays on offer a little each frame, the highlighted one first, so picking one doesn't wait. */
  function getAhead() {
    if (now.phase !== "huddle") return
    const until = performance.now() + AHEAD
    for (const call of [now.choices[now.aimed], ...now.choices]) {
      const draft = draftOf(call)
      while (!draft.plan) {
        work(draft)
        if (performance.now() >= until) return
      }
    }
  }

  function snap() {
    if (now.phase !== "ready" || eyes.spread() === null || now.clock - now.since < STRAY) return
    const play = lineUp()
    Object.assign(now, { play, phase: "live", heard: play, early: null, queued: null, skip: false, unseen: null })
    sound("snap")
    hands.reset()
    if (now.call?.kind === "run") hands.forgetKeys()
    changed()
  }

  /** Back to the three plays, once a down: the defense has been seen by now, so looking at it for every play would be too easy. */
  function change() {
    if (now.phase !== "ready" || now.changed) return
    Object.assign(now, { phase: "huddle", changed: true, since: now.clock, aimed: Math.max(0, now.choices.indexOf(now.call!)), call: null })
    eyes.ahead()
    sound("click")
    changed()
  }

  /** A tap or Space moves on once the result has been seen. */
  function skip() {
    const result = now.play?.result
    if (result && result.age > STRAY) now.skip = true
  }

  function throwTo(receiver: number, bullet: boolean) {
    if (now.phase !== "live" || now.queued === "run") return
    if (now.play!.time < SETTLE) return void (now.queued = { receiver, bullet })
    if (!canAct(now.play!)) return // a ball is already on its way
    now.ball = eyes.ball()
    now.play = throwBall(now.play!, receiver, bullet)
    // Keys held until now were for looking around. Any pressed while the ball is in the air steer after the catch.
    hands.forgetKeys()
    changed()
  }

  /** A throw to someone who isn't on the screen. It doesn't go anywhere, but it says why. */
  function unseen(receiver: number) {
    if (now.phase !== "live" || now.play!.run || now.play!.pass || now.play!.carry) return
    now.unseen = { receiver, at: now.clock }
    sound("refused")
  }

  function startRun() {
    if (now.phase !== "live" || now.play!.carry) return
    if (now.play!.time < SETTLE && !now.play!.run) return void (now.queued = "run")
    now.play = scramble(now.play!)
    if (!now.play.carry) return
    hands.letGo(true)
    changed()
  }

  /** A juke or a spin, toward whichever side they're steering. */
  function tryMove(kind: Move) {
    if (now.phase !== "live") return
    const { x } = hands.steering()
    const { carry, pass, run } = now.play!
    // While the ball is on its way to a runner, or the runner is still getting hold of it, it waits.
    if (!carry) return void (now.early = pass || run ? { kind, at: now.clock } : null)
    const wait = carry.recharge
    now.early = wait > 0 && (wait <= EARLY || !carry.moves) ? { kind, at: now.clock } : null
    if (now.early) return
    // One flash at a time, so the bar still shows it filling up while they keep pressing
    if (following(now.play!) && wait > 0 && now.clock - now.refused > 0.8) {
      now.refused = now.clock
      sound("refused")
    }
    now.play = dodge(now.play!, kind, Math.abs(x) > 0.3 ? x : 0)
  }

  /** The play is over: the defense learns from it, and the result shows. */
  function finish({ outcome, receiver }: Result) {
    now.phase = "result"
    now.legs = rememberRun(now.legs, outcome)
    now.ground = rememberHandoff(now.ground, outcome)
    if (outcome.kind === "complete") {
      if (now.mode === "hard" && now.call?.kind === "pass") now.tape = remember(now.tape, now.call.play, receiver)
    }
    hands.letGo()
    changed()
  }

  function nextPlay() {
    const { outcome } = now.play!.result!
    now.plays.push({ left: now.run.secondsLeft, outcome })
    now.run = applyPlay(now.run, outcome)
    now.count += 1
    if (!now.run.over) return huddle()
    Object.assign(now, { phase: "over", play: null, call: null, choices: [] })
    eyes.ahead()
    sound("final")
    over(now.run)
    changed()
  }

  /** The tip for this moment. */
  function tipNow(play: LivePlay): Tip {
    if (play.carry && play.carry.reader >= 0) return "READ IT!"
    if (following(play)) {
      if (play.carry!.slowed > 0) return play.carry!.early ? "TOO EARLY" : "NOBODY CLOSE"
      return hands.resting() ? "Let go, then drag to run" : ""
    }
    if (!canAct(play)) return ""
    if (now.unseen && now.clock - now.unseen.at < UNSEEN) return `Look for ${now.unseen.receiver + 1} first`
    const held = hands.hold()
    return held && isBullet(play, held.since) ? "Let go to throw" : ""
  }

  function live(seconds: number) {
    const before = now.play!
    // The clock waits during a run after a catch, so running for more is never a mistake.
    const second = Math.ceil(now.run.secondsLeft)
    if (!before.caught) now.run = tick(now.run, seconds)
    if (Math.ceil(now.run.secondsLeft) !== second) {
      if (second <= 11 && now.run.secondsLeft > 0) sound("tick")
      changed()
    }
    now.play = stepPlay(before, hands.steering(), seconds * eyes.pace(before) * hurriedBy(before))
    if (following(now.play) && !following(before)) {
      hands.takeOver()
      if (now.early && now.clock - now.early.at > EARLY) now.early = null // pressed long before there was anyone to move
      now.runs += 1
      changed()
    }
    if (now.queued && now.play.time >= SETTLE) {
      const { queued } = now
      now.queued = null
      hands.drop()
      if (queued === "run") startRun()
      else throwTo(queued.receiver, queued.bullet)
    }
    const ran = now.play.carry?.elapsed ?? 0
    if (ran >= KEPT && before.carry!.elapsed < KEPT && following(now.play)) hands.useKeys()
    if (now.early && now.play.carry?.recharge === 0) tryMove(now.early.kind)
    const spot = spotOf(now)
    const tip = tipNow(now.play)
    if (tip !== now.tip || spot !== now.spot) {
      Object.assign(now, { tip, spot })
      changed()
    }
    if (now.play.result) finish(now.play.result)
  }

  function showResult(seconds: number) {
    now.play = stepPlay(now.play!, hands.steering(), seconds)
    const { clock, penalty } = clockOf(now.run, now.play)
    if (penalty && clock !== now.shownClock) {
      now.shownClock = clock
      sound("tick")
      changed()
    }
    const { age, touchdown, outcome } = now.play.result!
    const [all, least] = SHOWN[touchdown ? "touchdown" : outcome.kind === "intercepted" ? "intercepted" : "usual"]
    if (age > all || (now.skip && age > least)) nextPlay()
  }

  /** One moment of the game. Returns the play to draw. */
  function frame(seconds: number): LivePlay {
    now.clock += seconds
    if (now.phase === "live") live(seconds)
    else if (now.phase === "result") showResult(seconds)

    const play = lineUp()
    // Turning a phone can bring a different defense, so the card is drawn again.
    if (now.phase === "ready" && now.mapped !== play) {
      now.mapped = play
      changed()
    }
    if (now.heard && (now.phase === "live" || now.phase === "result")) {
      soundsOf(now.heard, play, now.run.toGo).forEach(sound)
      if (!now.heard.result) roar(roarFor(play))
      now.heard = play
    }
    return play
  }

  return { now: now as Readonly<typeof now>, hud, kickOff, stop, pick, flip, aim, change, snap, skip, throwTo, unseen, scramble: startRun, dodge: tryMove, frame, getAhead }
}
