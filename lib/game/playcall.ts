import { COVERAGE, FAIR, type Mode, MODES } from "./config"
import { CALLS, type CallName, type Defense, defendersAt, isBlitz } from "./coverage"
import { pocketSeconds } from "./drive"
import { lookAt } from "./pass"
import { type Plan, PLAYS, receiverAt, startsOf } from "./routes"
import { throwTo } from "./throw"

/** Random numbers that repeat for the same seed. */
function dice(seed: number) {
  let state = (seed * 2654435761) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let n = Math.imul(state ^ (state >>> 15), 1 | state)
    n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296
  }
}

export interface Setup {
  spread?: number
  maxZ?: number // the back of the end zone
  mode?: Mode
  watch?: number[] // receivers to take away
}

/** One defense against one play. */
export function setUp(play: number, call: CallName, seed: number, { spread = 1, maxZ = Infinity, mode = "hard", watch = [] }: Setup = {}): Plan {
  const roll = dice(seed)
  const [best, worst] = COVERAGE.skill
  const called = PLAYS[play % PLAYS.length]
  const starts = startsOf(called)
  // The calls are drawn up for a slot receiver on the left, so everyone inside flips when it's on the right.
  const jobs = CALLS[call].map((job, i) =>
    job.kind === "zone" && called.slot === "right" && i !== 0 && i !== 2 ? { ...job, at: { ...job.at, x: -job.at.x } } : { ...job },
  )
  // A double team can be on anyone, but goes to whoever has been hurting them.
  const anyone = Math.floor(roll() * 3)
  const doubled = watch[0] ?? anyone
  jobs.forEach((job) => {
    if (job.kind === "man" && "help" in job) job.on = doubled
  })
  const isMan = jobs[0].kind === "man"
  const press = starts.map(() => isMan && roll() < 0.4)
  const defense: Defense = {
    name: call,
    jobs,
    press,
    mode,
    skill: jobs.map((_, i) => Math.max(0.08, best + (worst - best) * (watch.includes(i) ? 0 : roll()) + MODES[mode].react)),
  }
  return {
    defense,
    receivers: called.routes.map((route, i) => ({
      start: { x: starts[i], z: 0 },
      route,
      spread,
      maxZ,
      jam: press[i] ? COVERAGE.jam : 0,
    })),
  }
}

/** The moments in a play that are checked. */
const moment = (plan: Plan, i: number) => 0.6 + ((pocketSeconds(isBlitz(plan.defense)) - 0.6) * i) / 10

/** How often these receivers are open. */
function opening(plan: Plan, receivers: number[]) {
  let times = 0
  for (let i = 0; i < 10; i++) {
    for (const touch of ["bullet", "lob"] as const) {
      for (const receiver of receivers) if (lookAt(plan, throwTo(plan, receiver, moment(plan, i), touch)) === "open") times++
    }
  }
  return times
}

/**
 * How many of ten moments have someone open, the share of all throws that are good, and how many receivers win.
 * clear is the longest anyone stays open, in seconds, while also looking open from the pocket.
 */
export function openness(plan: Plan) {
  let moments = 0
  let open = 0
  const wins = [0, 0, 0]
  const streak = [0, 0, 0]
  let longest = 0
  for (let i = 0; i < 10; i++) {
    const t = moment(plan, i)
    let now = 0
    const before = [...wins]
    for (const touch of ["bullet", "lob"] as const) {
      plan.receivers.forEach((_, receiver) => {
        if (lookAt(plan, throwTo(plan, receiver, t, touch)) === "open") {
          now++
          wins[receiver]++
        }
      })
    }
    const defenders = defendersAt(plan.receivers, plan.defense, t)
    plan.receivers.forEach((receiver, n) => {
      const at = receiverAt(receiver, t)
      const roomy = wins[n] > before[n] && defenders.every(({ x, z }) => Math.hypot(x - at.x, z - at.z) >= FAIR.space)
      streak[n] = roomy ? streak[n] + 1 : 0
      longest = Math.max(longest, streak[n])
    })
    open += now
    if (now) moments++
  }
  const clear = longest * (moment(plan, 1) - moment(plan, 0))
  return { moments, clear, share: open / 60, winners: wins.filter((times) => times >= 2).length, wins }
}

/** The plays in a different order each time through, so what comes next can't be guessed. */
export function playAt(seed: number, count: number) {
  const roll = dice(seed * 17 + Math.floor(count / PLAYS.length))
  const order = PLAYS.map((_, i) => ({ i, at: roll() })).sort((a, b) => a.at - b.at)
  return order[count % PLAYS.length].i
}

/** Picks the defense for a play: a few are drawn up, and the first fair one is used. */
export function callPlay(play: number, seed: number, setup: Setup = {}): Plan {
  const roll = dice(seed * 31 + play)
  const names = Object.keys(CALLS) as CallName[]
  const [low, high] = MODES[setup.mode ?? "hard"].share
  let closest: { plan: Plan; off: number } | null = null
  const watch = setup.watch ?? []
  // Every route gets its turn to be the answer. Without this, the short ones nearly always are.
  const free = [0, 1, 2].filter((receiver) => !watch.includes(receiver))
  const featured = free[Math.floor(roll() * free.length)]
  for (let i = 0; i < (watch.length ? FAIR.watchedTries : FAIR.tries); i++) {
    const plan = setUp(play, names[Math.floor(roll() * names.length)], Math.floor(roll() * 1e9), setup)
    // Whoever is being taken away comes first, and rules out most of them cheaply.
    if (closest && watch.length && opening(plan, watch) * 0.15 >= closest.off) continue
    const { moments, clear, share, winners, wins } = openness(plan)
    // Someone always has to be locked down.
    const given = watch.reduce((sum, receiver) => sum + wins[receiver], 0)
    const off =
      (winners === 3 ? 0.5 : 0) +
      Math.max(0, FAIR.clear - clear) * 1.5 +
      given * 0.15 +
      Math.max(0, FAIR.featured - wins[featured]) * 0.08 +
      Math.max(0, Math.max(...wins) - FAIR.tooEasy) * 0.04 +
      Math.max(0, FAIR.moments - moments) / 5 + Math.max(0, low - share) + Math.max(0, share - high)
    if (off === 0) return plan
    if (!closest || off < closest.off) closest = { plan, off }
  }
  return closest!.plan
}
