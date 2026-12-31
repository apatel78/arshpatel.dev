import { DRIVE, SCORE } from "./config"
import { advance, type Downs, firstDown, lost, type PlayOutcome, yardsGained } from "./downs"

// Quick Play: one drive after another against the clock, for arcade points.
// Losing the ball costs points, time and field position, but only the clock ends the run.

export interface Run extends Downs {
  score: number
  touchdowns: number
  streak: number
  plays: number
  secondsLeft: number
  over: boolean
}

export function newRun(): Run {
  return {
    ...firstDown(DRIVE.startLine),
    score: 0,
    touchdowns: 0,
    streak: 0,
    plays: 0,
    secondsLeft: DRIVE.runSeconds,
    over: false,
  }
}

/** Runs the clock. A play already under way when it hits zero still counts. */
export function tick(run: Run, seconds: number): Run {
  return run.over ? run : { ...run, secondsLeft: Math.max(0, run.secondsLeft - seconds) }
}

/** How many times over a play's yards count, for a first down or a long gain. */
export const timesFor = ({ toGo }: Downs, gained: number) => SCORE.long.find(({ yards }) => gained >= yards)?.times ?? (gained >= toGo ? SCORE.firstDown : 1)

export function applyPlay(run: Run, play: PlayOutcome): Run {
  if (run.over) return run
  const clock = (seconds: number) => {
    const secondsLeft = Math.max(0, run.secondsLeft - seconds)
    return { secondsLeft, over: secondsLeft === 0 }
  }
  const next = { ...run, plays: run.plays + 1, ...clock(play.kind === "sack" ? DRIVE.sackSeconds : DRIVE.huddleSeconds) }
  const turnover = (points: number) => ({ ...next, score: run.score - points, ...firstDown(DRIVE.turnoverLine), ...clock(DRIVE.turnoverSeconds), streak: 0 })

  if (lost(play)) return turnover(SCORE.turnover)

  const gained = yardsGained(run.ballOn, play)
  if (play.kind === "complete") {
    next.streak = Math.min(SCORE.maxStreak, run.streak + 1)
    const bonus = 1 + (next.streak - 1) * SCORE.streakBonus
    // The bonus is for throwing, so yards after the catch count the same as on any run.
    const ran = Math.min(Math.max(0, gained), Math.max(0, play.after ?? 0))
    next.score += Math.round(((Math.max(0, gained) - ran) * bonus + ran) * SCORE.perYard * timesFor(run, gained))
  } else if (play.kind === "run") {
    // Running scores yards, but doesn't build or break a passing streak.
    next.score += Math.round(Math.max(0, gained) * (play.by === "back" ? SCORE.perHandoffYard : SCORE.perYard) * timesFor(run, gained))
  } else {
    next.streak = 0
    if (play.kind === "sack") next.score -= SCORE.sack
  }

  const moved = advance(run, gained)
  if (moved.next === "touchdown") {
    // Score it and start again from our own 25.
    next.score += SCORE.touchdown
    next.touchdowns += 1
    Object.assign(next, firstDown(DRIVE.startLine))
  } else if (moved.next === "turnover") return turnover(SCORE.failedFourth)
  else Object.assign(next, moved.downs)
  return next
}
