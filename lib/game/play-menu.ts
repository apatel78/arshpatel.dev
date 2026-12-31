import { FIELD, RUNS } from "./config"
import type { Downs } from "./downs"
import { flipRun, type RunCall, type RunKind, runAt } from "./handoff"
import { playAt } from "./playcall"
import { type Depth, flipPlay, PLAYS, playOf } from "./routes"

// The plays to choose from before each snap. Any mode can use it: it only looks at the down and where the ball is.

export type PlayCall = { kind: "pass"; play: number } | { kind: "run"; run: RunCall }

type Want = "run" | "push" | "draw" | Depth

/** The kinds of play that make sense here. */
function wants({ ballOn, down, toGo }: Downs, count: number): [Want, Want, Want] {
  if (toGo <= 2) return ["push", "run", "short"]
  if (FIELD.length - ballOn <= 10) return ["run", "short", "medium"]
  if (down >= 3 && toGo >= 8) return ["draw", "medium", "deep"]
  return ["run", count % 2 ? "medium" : "short", "deep"]
}

/** A pass of this depth, in the shuffled order of the plays, so none comes back until the others of its kind have been offered. */
function passFor(depth: Depth, seed: number, count: number): PlayCall {
  const kind = PLAYS.filter((play) => play.depth === depth).length
  const round = Math.floor(count / kind) * PLAYS.length
  const order = PLAYS.map((_, i) => playAt(seed, round + i)).filter((play) => PLAYS[play].depth === depth)
  return { kind: "pass", play: order[count % kind] }
}

const PUSH: RunKind[] = ["dive", "power", "inside"] // for a yard or two

/** Three plays to pick from. The same moment of the same game always offers the same ones. */
export function choicesFor(seed: number, count: number, downs: Downs): PlayCall[] {
  const used: RunKind[] = []
  /** The next run dealt that fits and isn't on another card. */
  const runFor = (fits: (kind: RunKind) => boolean): PlayCall => {
    let next = count
    while (used.includes(runAt(seed, next).kind) || !fits(runAt(seed, next).kind)) next++
    const run = runAt(seed, next)
    used.push(run.kind)
    return { kind: "run", run }
  }
  return wants(downs, count).map((want) => {
    if (want === "run") return runFor(() => true)
    if (want === "push") return runFor((kind) => PUSH.includes(kind))
    if (want === "draw") return runFor((kind) => kind === "draw")
    return passFor(want, seed, count)
  })
}

/** The same play the other way around. */
export const flip = (call: PlayCall): PlayCall => (call.kind === "run" ? { kind: "run", run: flipRun(call.run) } : { kind: "pass", play: flipPlay(call.play) })

export const callName = (call: PlayCall) => (call.kind === "run" ? `${RUNS[call.run.kind].name} ${call.run.side < 0 ? "left" : "right"}` : playOf(call.play).name)

export const callType = (call: PlayCall) => (call.kind === "run" ? "run" : playOf(call.play).depth)
