import { DRIVE, FIELD, PASSES } from "./config"
import type { Downs } from "./downs"
import type { LivePlay } from "./live-play"

// Every sound in the game is made here in code, from a few notes and some filtered noise, except the crowd. That's three recordings.
// What to play comes only from things that have already happened, so nothing gives away a pass in the air.

export type SoundName =
  | "snap" | "lob" | "bullet" | "catch" | "handoff" | "tackle" | "drop" | "knock" | "juke" | "spin" | "refused"
  | "whistle" | "final" | "firstDown" | "touchdown" | "groan" | "tick" | "door" | "click"

/** One note, or a burst of noise. Times are seconds, pitches are hertz. */
interface Note {
  wave: "square" | "triangle" | "sine" | "noise"
  at: number // from the start of the sound
  lasts: number
  from: number // pitch, or the middle of the band for noise
  to?: number // what it slides to
  loud: number // 0 to 1
  soft?: number // seconds to fade in
  wobble?: number // times a second, like the ball in a whistle
}

const note = (wave: Note["wave"], at: number, lasts: number, from: number, loud: number, more: Partial<Note> = {}): Note => ({ wave, at, lasts, from, loud, ...more })
const tune = (at: number, step: number, loud: number, pitches: number[]) => pitches.map((pitch, i) => note("square", at + i * step, step * (i === pitches.length - 1 ? 3 : 0.9), pitch, loud))
const blow = (at: number, lasts: number) => [note("square", at, lasts, 2350, 0.07, { wobble: 34, soft: 0.01 }), note("noise", at, lasts, 2600, 0.05, { soft: 0.01 })]

export const SOUNDS: Record<SoundName, Note[]> = {
  snap: [note("noise", 0, 0.05, 1500, 0.3), note("noise", 0.07, 0.12, 380, 0.4), note("triangle", 0.07, 0.1, 130, 0.25, { to: 70 })], // the ball, then pads
  lob: [note("noise", 0, 0.15, 600, 0.36, { to: 1300, soft: 0.02 })],
  bullet: [note("noise", 0, 0.18, 900, 0.42, { to: 2600, soft: 0.02 })],
  catch: [note("noise", 0, 0.05, 1100, 0.4), note("triangle", 0, 0.09, 240, 0.35, { to: 150 })],
  handoff: [note("noise", 0, 0.06, 700, 0.25), note("triangle", 0, 0.07, 170, 0.2, { to: 120 })],
  tackle: [note("noise", 0, 0.16, 320, 0.7, { to: 160 }), note("triangle", 0, 0.18, 120, 0.55, { to: 45 }), note("noise", 0.02, 0.05, 1900, 0.18)],
  drop: [note("triangle", 0, 0.09, 190, 0.3, { to: 95 }), note("triangle", 0.2, 0.07, 160, 0.16, { to: 90 }), note("triangle", 0.34, 0.05, 140, 0.08, { to: 85 })], // it bounces
  knock: [note("noise", 0, 0.05, 1500, 0.4), note("triangle", 0.18, 0.08, 180, 0.2, { to: 95 })],
  juke: [note("noise", 0, 0.14, 1900, 0.36, { to: 900 }), note("noise", 0.1, 0.07, 500, 0.35)],
  spin: [note("noise", 0, 0.1, 800, 0.34, { to: 1500, soft: 0.02 }), note("noise", 0.13, 0.1, 1000, 0.3, { to: 1800, soft: 0.02 })],
  refused: [note("square", 0, 0.06, 150, 0.07)],
  whistle: blow(0.28, 0.32),
  final: [...blow(0.3, 0.22), ...blow(0.62, 0.22), ...blow(0.94, 0.7)],
  firstDown: tune(0.55, 0.09, 0.075, [523, 659, 784]),
  touchdown: [...tune(0.1, 0.11, 0.085, [392, 523, 659, 784, 659, 784, 1047]), ...[523, 659].map((pitch) => note("triangle", 0.76, 0.36, pitch, 0.16))],
  groan: tune(0.15, 0.17, 0.085, [330, 277, 220]),
  tick: [note("square", 0, 0.035, 980, 0.055)],
  door: [note("triangle", 0, 0.09, 330, 0.2, { to: 440 }), note("triangle", 0.09, 0.14, 494, 0.2, { to: 660 }), note("noise", 0, 0.07, 420, 0.18)],
  click: [note("square", 0, 0.03, 620, 0.05)],
}

/** What to play for whatever happened between two moments of the same play. toGo is how far a first down was. */
export function soundsOf(before: LivePlay, after: LivePlay, toGo: number): SoundName[] {
  const all: SoundName[] = []
  if (!before.pass && after.pass) all.push(after.pass.flight.readTime === PASSES.bullet.readTime ? "bullet" : "lob")
  if (!before.carry && after.carry) all.push(after.caught ? "catch" : "handoff")
  if (after.carry?.move && after.carry.move.kind !== before.carry?.move?.kind) all.push(after.carry.move.kind)
  if (before.result || !after.result) return all

  const { outcome, touchdown, landing } = after.result
  if (outcome.kind === "complete" && !after.carry) all.push("catch")
  if (outcome.kind === "incomplete") all.push(outcome.why === "broken up" ? "knock" : "drop")
  if (outcome.kind === "intercepted") all.push("catch", "groan")
  if (outcome.kind === "fumbled") all.push(...(after.carry ? [] : ["tackle" as const]), "drop", "groan")
  if (outcome.kind === "sack" || after.carry?.end === "tackled" || (outcome.kind === "complete" && !after.carry && !touchdown && landing)) all.push("tackle")
  if (touchdown) return [...all, "touchdown"]
  all.push("whistle")
  if (outcome.kind === "complete" || outcome.kind === "run") {
    if (outcome.yards >= toGo) all.push("firstDown")
  }
  return all
}

/** How loud the crowd murmurs, from 0 to 1: more near the goal line, on fourth down and at the end. Nothing here knows about the play. */
export function crowdLevel({ ballOn, down }: Downs, secondsLeft: number, playing: boolean) {
  if (!playing) return 0.35
  return 0.5 + (ballOn >= FIELD.length - 20 ? 0.15 : 0) + (down === DRIVE.downs ? 0.15 : 0) + (secondsLeft <= 10 ? 0.2 : 0)
}

/** How much the crowd roars once a play is over, from 0 to 1. */
export function roarFor({ result }: LivePlay) {
  if (!result) return 0
  if (result.touchdown) return 1
  const { outcome } = result
  if (outcome.kind !== "complete" && outcome.kind !== "run") return 0
  const { yards } = outcome
  return yards >= 50 ? 1 : yards >= 25 ? 0.8 : yards >= 10 ? 0.5 : 0
}

/** Two seconds of noise that every sound shares. */
export function makeNoise(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  return buffer
}

/** Lines up a sound's notes to play from now on. */
export function schedule(ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, name: SoundName) {
  for (const { wave, at, lasts, from, to, loud, soft = 0.004, wobble } of SOUNDS[name]) {
    const start = ctx.currentTime + at
    const end = start + lasts
    const level = ctx.createGain()
    level.gain.setValueAtTime(0.0001, start)
    level.gain.linearRampToValueAtTime(loud, start + soft)
    // Hits die away at once. Longer sounds hold first.
    if (lasts > 0.12) level.gain.setValueAtTime(loud, start + Math.max(soft, lasts * (lasts > 0.5 ? 0.45 : 0.3)))
    level.gain.exponentialRampToValueAtTime(0.0001, end)
    level.connect(out)
    const slide = (pitch: AudioParam) => {
      pitch.setValueAtTime(from, start)
      if (to) pitch.exponentialRampToValueAtTime(to, end)
    }
    let source: AudioBufferSourceNode | OscillatorNode
    if (wave === "noise") {
      source = ctx.createBufferSource()
      source.buffer = noise
      source.loop = true
      const band = ctx.createBiquadFilter()
      band.type = "bandpass"
      band.Q.value = 0.8
      slide(band.frequency)
      source.connect(band).connect(level)
      source.start(start, Math.random())
    } else {
      source = ctx.createOscillator()
      source.type = wave
      slide(source.frequency)
      if (wobble) {
        const shake = ctx.createOscillator()
        const depth = ctx.createGain()
        shake.frequency.value = wobble
        depth.gain.value = from * 0.05
        shake.connect(depth).connect(source.frequency)
        shake.start(start)
        shake.stop(end)
      }
      source.connect(level)
      source.start(start)
    }
    source.stop(end + 0.02)
  }
}

const VOLUME = 0.6
const CROWD = 0.5 // the murmur, at its loudest
const CHEER = 0.8

// Real crowds, all CC0 from freesound.org: a thousand people chatting (360703), a crowd cheering a win (397434) and a roar at a match (324756)
const TAPES = { murmur: "/play/crowd.mp3", cheer: "/play/cheer.mp3", roar: "/play/roar.mp3" }
const LOOP = { from: 0.5, to: 15.5 } // of the murmur, in seconds. The rest repeats, since an mp3 starts with a little silence

const TAPE_RATE = 32000 // what they were saved at. Browsers would stretch them to more, which only takes more memory

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noise: AudioBuffer | null = null
let on = true
let crowd: GainNode | null = null
let cheers: { cheer: AudioBuffer; roar: AudioBuffer } | null = null
let level = 0
let called = false // whether the crowd has been loaded, or is on its way
let visit = 0 // goes up when the crowd is let go, so one that was still on its way is ignored
let murmuring: AudioBufferSourceNode | null = null

function build() {
  ctx = new AudioContext()
  noise = makeNoise(ctx)
  master = ctx.createGain()
  master.gain.value = on ? VOLUME : 0
  // Keeps a pile of sounds at once from crackling
  master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
  if (level) callFans()
}

/** Loads the crowd the first time it's needed. The town never does. */
function callFans() {
  if (!ctx || called) return
  called = true
  void fillStands(ctx, master!).catch(() => {}) // the game works without a crowd
}

async function fillStands(room: AudioContext, out: AudioNode) {
  const from = visit
  const tapes = new OfflineAudioContext(1, 1, TAPE_RATE)
  const [murmur, cheer, roar] = await Promise.all(
    [TAPES.murmur, TAPES.cheer, TAPES.roar].map(async (tape) => tapes.decodeAudioData(await (await fetch(tape)).arrayBuffer())),
  )
  if (ctx !== room || visit !== from) return // the page or the stadium was left in the meantime
  cheers = { cheer, roar }
  crowd = room.createGain()
  crowd.gain.value = 0
  crowd.connect(out)
  const source = room.createBufferSource()
  source.buffer = murmur
  source.loop = true
  source.loopStart = LOOP.from
  source.loopEnd = LOOP.to
  source.connect(crowd)
  source.start(0, LOOP.from)
  murmuring = source
  followCrowd()
}

/** Browsers only allow sound after a tap or a key, and a phone can take it away again, so every one of them tries. */
function wake() {
  if (!on || document.hidden) return
  try {
    if (!ctx) build()
    if (ctx!.state !== "running") void ctx!.resume().catch(() => {})
  } catch {
    // No sound here. The game works without it.
  }
}

/** Starts listening for the first tap or key. Returns a way to stop everything. */
export function startSound() {
  const events = ["pointerup", "keydown", "click"] as const
  const hide = () => {
    if (document.hidden) void ctx?.suspend().catch(() => {})
    else wakeAgain()
  }
  // Coming back, there was already a tap before, so most browsers allow it.
  const wakeAgain = () => ctx && wake()
  events.forEach((name) => window.addEventListener(name, wake, true))
  document.addEventListener("visibilitychange", hide)
  return () => {
    events.forEach((name) => window.removeEventListener(name, wake, true))
    document.removeEventListener("visibilitychange", hide)
    void ctx?.close().catch(() => {})
    ctx = master = noise = crowd = cheers = murmuring = null
    visit++
    level = 0
    called = false
  }
}

export function play(name: SoundName) {
  if (on && ctx?.state === "running") schedule(ctx, master!, noise!, name)
}

/** How loud the crowd should be, from 0 to 1. It gets there gradually. */
export function setCrowd(to: number) {
  if (to === level) return
  level = to
  if (level) callFans()
  followCrowd()
}

/** Leaving the stadium: the crowd fades out and its recordings are let go. */
export function clearStands() {
  setCrowd(0)
  if (ctx) murmuring?.stop(ctx.currentTime + 2)
  murmuring = crowd = cheers = null
  called = false
  visit++
}

function followCrowd() {
  if (ctx && crowd) crowd.gain.setTargetAtTime(level * CROWD, ctx.currentTime, 0.4)
}

/** The crowd cheers, by how much from 0 to 1, then settles down. The whole stadium joins in for the biggest plays. */
export function roar(much: number) {
  if (!much || !on || !cheers || ctx?.state !== "running") return
  const now = ctx.currentTime
  const holds = 1 + much * 3.5
  for (const tape of much === 1 ? [cheers.cheer, cheers.roar] : [cheers.cheer]) {
    const loud = ctx.createGain()
    loud.gain.setValueAtTime(much * CHEER, now)
    loud.gain.setTargetAtTime(0, now + holds, 0.8)
    loud.connect(master!)
    const source = ctx.createBufferSource()
    source.buffer = tape
    source.connect(loud)
    source.start(now)
    source.stop(now + holds + 5)
  }
}

/** Turns it all on or off. tapped is for when the player just asked for it, which is when a browser lets sound start. */
export function setSound(value: boolean, tapped = false) {
  on = value
  if (on && tapped) wake()
  if (ctx && master) master.gain.setTargetAtTime(on ? VOLUME : 0, ctx.currentTime, 0.02)
}
