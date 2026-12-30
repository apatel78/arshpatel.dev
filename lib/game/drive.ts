import { DRIVE, FIELD, SCORE } from "./config"
import type { Miss } from "./pass"

export type PlayOutcome =
  | { kind: "complete"; yards: number }
  | { kind: "incomplete"; why?: Miss }
  | { kind: "sack" }
  | { kind: "run"; yards: number }
  | { kind: "intercepted" }

export type RunEnd = "time" | "downs"

export interface Run {
  ballOn: number // yards from our own goal line
  down: number
  toGo: number
  score: number
  touchdowns: number
  streak: number
  plays: number
  secondsLeft: number
  over: RunEnd | null
}

export function newRun(): Run {
  return {
    ballOn: DRIVE.startLine,
    down: 1,
    toGo: DRIVE.yardsToGain,
    score: 0,
    touchdowns: 0,
    streak: 0,
    plays: 0,
    secondsLeft: DRIVE.runSeconds,
    over: null,
  }
}

/** Seconds before the rush gets home. */
export const pocketSeconds = (blitz = false) => DRIVE.pocketSeconds * (blitz ? DRIVE.blitzPocket : 1)

/** Runs the clock. A play already under way when it hits zero still counts. */
export function tick(run: Run, seconds: number): Run {
  return run.over ? run : { ...run, secondsLeft: Math.max(0, run.secondsLeft - seconds) }
}

export function applyPlay(run: Run, play: PlayOutcome): Run {
  if (run.over) return run
  const next = { ...run, plays: run.plays + 1, secondsLeft: Math.max(0, run.secondsLeft - DRIVE.huddleSeconds) }

  if (play.kind === "intercepted") {
    // It costs time and field position, but not the run.
    const secondsLeft = Math.max(0, run.secondsLeft - DRIVE.interceptionSeconds)
    return {
      ...next,
      streak: 0,
      secondsLeft,
      ballOn: DRIVE.startLine,
      down: 1,
      toGo: DRIVE.yardsToGain,
      over: secondsLeft === 0 ? "time" : null,
    }
  }

  const room = FIELD.length - run.ballOn
  const gained =
    play.kind === "complete" || play.kind === "run" ? Math.max(1 - run.ballOn, Math.min(play.yards, room)) : play.kind === "sack" ? -Math.min(DRIVE.sackYards, run.ballOn - 1) : 0

  next.ballOn = run.ballOn + gained
  if (play.kind === "complete") {
    next.streak = Math.min(SCORE.maxStreak, run.streak + 1)
    const bonus = 1 + (next.streak - 1) * SCORE.streakBonus
    next.score += Math.round(Math.max(0, gained) * SCORE.perYard * bonus) + (gained >= SCORE.bigPlayYards ? SCORE.bigPlay : 0)
  } else if (play.kind === "run") {
    // Running scores yards, but doesn't build or break a passing streak.
    next.score += Math.max(0, gained) * SCORE.perYard + (gained >= SCORE.bigPlayYards ? SCORE.bigPlay : 0)
  } else {
    next.streak = 0
  }

  if (next.ballOn >= FIELD.length) {
    // Touchdown: score it and start again from our own 25.
    next.score += SCORE.touchdown
    next.touchdowns += 1
    next.ballOn = DRIVE.startLine
    next.down = 1
    next.toGo = DRIVE.yardsToGain
  } else if (gained >= run.toGo) {
    next.down = 1
    next.toGo = Math.min(DRIVE.yardsToGain, FIELD.length - next.ballOn)
  } else if (run.down >= DRIVE.downs) {
    return { ...next, over: "downs" }
  } else {
    next.down = run.down + 1
    next.toGo = run.toGo - gained
  }

  return next.secondsLeft <= 0 ? { ...next, over: "time" } : next
}

/** For the scoreboard: "2nd & 7 at OPP 34". */
export function situation(run: Run) {
  const down = ["1st", "2nd", "3rd", "4th"][run.down - 1]
  const goal = run.ballOn + run.toGo >= FIELD.length
  const side = run.ballOn === 50 ? "50" : run.ballOn < 50 ? `OWN ${run.ballOn}` : `OPP ${FIELD.length - run.ballOn}`
  return `${down} & ${goal ? "goal" : run.toGo} at ${side}`
}
