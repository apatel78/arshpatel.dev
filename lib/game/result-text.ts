import { fromBehind } from "./carry"
import { DRIVE, FIELD, type Mode } from "./config"
import { lost, type PlayOutcome, yardsGained } from "./downs"
import { applyPlay, type Run, timesFor } from "./drive"
import { following, type LivePlay, type Result } from "./live-play"
import type { Spoiled } from "./pass"

// What the screen says about a play: the clock, the yard line, and how it turned out.

/** The yard line of whoever is running with the ball, or where the play started. */
export const spotOf = ({ run, play }: { run: Run; play: LivePlay | null }) =>
  play?.carry ? Math.max(1, Math.min(FIELD.length - 1, run.ballOn + Math.round(play.carry.runner.z))) : run.ballOn

const DRAIN = 0.9 // seconds the clock takes to run down after a sack or a turnover, so it's seen

/** What the clock shows. After a play that costs extra time, it runs down instead of jumping. */
export function clockOf(run: Run, play: LivePlay | null) {
  if (!play?.result) return { clock: Math.ceil(run.secondsLeft), penalty: 0 }
  const { secondsLeft } = applyPlay(run, play.result.outcome)
  const gone = run.secondsLeft - secondsLeft
  if (gone <= DRIVE.huddleSeconds) return { clock: Math.ceil(secondsLeft), penalty: 0 }
  return { clock: Math.ceil(run.secondsLeft - gone * Math.min(1, play.result.age / DRAIN)), penalty: Math.ceil(gone) }
}

export function resultText({ outcome, touchdown }: Result) {
  if (touchdown) return "TOUCHDOWN!"
  if (outcome.kind === "complete" || outcome.kind === "run") {
    const yards = Math.abs(outcome.yards)
    return outcome.yards === 0 ? "NO GAIN" : `${outcome.yards < 0 ? "LOSS OF " : ""}${yards} ${yards === 1 ? "YARD" : "YARDS"}`
  }
  if (outcome.kind === "incomplete") return (outcome.why ?? "incomplete").toUpperCase()
  return { sack: "SACKED!", intercepted: "PICKED OFF!", fumbled: "FUMBLE!" }[outcome.kind]
}

const WHO = ["corner", "corner", "corner", "linebacker", "safety"]
const HOW: Record<Spoiled["how"], string> = {
  behind: "was right behind your receiver",
  lane: "stepped in front of it",
  over: "got there first",
}

/** Which defender spoiled a throw, and how. */
export const spoiledText = ({ defender, how }: Spoiled) => `The ${WHO[defender]} ${HOW[how]}`

/** The numbers on the final screen. */
export function statsOf(plays: readonly { outcome: PlayOutcome }[]) {
  const count = (...kinds: PlayOutcome["kind"][]) => plays.filter(({ outcome }) => kinds.includes(outcome.kind)).length
  const gains = plays.map(({ outcome }) => (outcome.kind === "complete" || outcome.kind === "run" ? outcome.yards : 0))
  return { thrown: count("complete", "incomplete", "intercepted"), caught: count("complete"), picked: count("intercepted"), longest: Math.max(0, ...gains) }
}

/** How a run ended, when that needs saying. */
function endOf(play: LivePlay) {
  const { outcome, touchdown } = play.result!
  if (!play.carry && outcome.kind === "complete" && !touchdown) {
    const caught = play.pass?.settled.result
    return caught?.kind === "complete" && caught.dive ? "DIVING CATCH" : "TACKLED AT THE CATCH"
  }
  if (!play.carry || !following(play)) return ""
  return play.carry.end === "out" ? "OUT OF BOUNDS" : fromBehind(play.carry) ? "CAUGHT FROM BEHIND" : ""
}

/** The smaller line under the result: what the play was worth, or what the defense did. */
export function resultNote(before: Run, after: Run, play: LivePlay, mode: Mode) {
  const { outcome, touchdown } = play.result!
  const { name, family } = play.plan.defense
  const spoiled = play.pass?.settled.spoiled
  const defense = spoiled ? `${name}. ${spoiledText(spoiled)}` : `Defense: ${name}`
  const fine = before.score > after.score ? `, -${before.score - after.score} POINTS` : ""
  // A failed last down is worth saying whatever the play was.
  if (!lost(outcome) && !touchdown && before.down === DRIVE.downs && yardsGained(before.ballOn, outcome) < before.toGo) return `-${DRIVE.turnoverSeconds} SEC${fine}. Turnover on downs`
  if (outcome.kind === "fumbled") return `-${DRIVE.turnoverSeconds} SEC${fine}. They got the ball`
  if (outcome.kind === "intercepted") return `-${DRIVE.turnoverSeconds} SEC${fine}. ${defense}`
  if (outcome.kind === "sack") return `-${DRIVE.sackSeconds} SEC${fine}. ${defense}${mode === "easy" && family === "blitz" ? ". Throw sooner, or scramble" : ""}`
  if (outcome.kind !== "complete" && outcome.kind !== "run") return defense
  const gained = yardsGained(before.ballOn, outcome)
  const times = timesFor(before, gained)
  const cheer = gained >= 50 ? "HUGE PLAY! " : gained >= 25 ? "BIG PLAY! " : !touchdown && gained >= before.toGo ? "FIRST DOWN! " : ""
  const points = after.score > before.score ? `${cheer}${times > 1 ? `x${times} ` : ""}+${after.score - before.score}` : ""
  const streak = outcome.kind === "complete" && after.streak > 1 ? `STREAK\u00a0${after.streak}` : ""
  return [endOf(play), [points, streak].filter(Boolean).join(" ")].filter(Boolean).join(" | ")
}
