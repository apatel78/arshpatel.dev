import { COVERAGE, FAIR, type Mode, MODES } from "./config"
import { CALLS, type CallName, callsIn, type Defense, defendersAt, type Family, isBlitz, MIX } from "./coverage"
import { isOpen } from "./pass"
import { pocketSeconds } from "./pocket"
import { dice } from "./rng"
import { type Plan, PLAYS, playOf, receiverAt, startsOf } from "./routes"
import { throwTo } from "./throw"

export interface Setup {
  spread?: number
  maxZ?: number // the back of the end zone
  mode?: Mode
  watch?: number[] // receivers to take away
  crowded?: boolean // they expect a run
}

/** One defense against one play. */
export function setUp(play: number, call: CallName, seed: number, { spread = 1, maxZ = Infinity, mode = "hard", watch = [], crowded = false }: Setup = {}): Plan {
  const roll = dice(seed)
  const [best, worst] = COVERAGE.skill
  const called = playOf(play)
  const starts = startsOf(called)
  const { name, family, jobs: drawn } = CALLS[call]
  // The calls are drawn up for a slot receiver on the left, so zones flip over when it's on the right, corners and all.
  const flip = called.slot === "right"
  const jobs = drawn.map((job, i) => {
    const mine = flip && i % 2 === 0 && i < 3 ? drawn[2 - i] : job
    return mine.kind === "zone" && flip ? { ...mine, at: { ...mine.at, x: -mine.at.x } } : { ...job }
  })
  // The safety can help on anyone, but goes to whoever has been hurting them.
  const anyone = Math.floor(roll() * 3)
  const doubled = watch[0] ?? anyone
  jobs.forEach((job) => {
    if (job.kind === "man" && "help" in job) job.on = doubled
  })
  const isMan = family !== "zone"
  const press = starts.map(() => isMan && roll() < 0.4)
  const defense: Defense = {
    name,
    family,
    jobs,
    press,
    mode,
    ...(crowded && { crowded }),
    ...(watch.length > 0 && { shade: watch[0] }),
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
      for (const receiver of receivers) if (isOpen(plan, throwTo(plan, receiver, moment(plan, i), touch))) times++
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
        if (isOpen(plan, throwTo(plan, receiver, t, touch))) {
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

/** Man, zone or a blitz, as often as each should be. */
export function familyFor(play: number, seed: number): Family {
  const roll = dice(seed * 53 + play * 7 + 11)()
  if (roll < MIX.man) return "man"
  return roll < MIX.man + MIX.zone ? "zone" : "blitz"
}

/** Picks the defense for a play. */
export function callPlay(play: number, seed: number, setup?: Setup): Plan {
  const tries = tryDefenses(play, seed, setup)
  for (;;) {
    const { done, value } = tries.next()
    if (done) return value
  }
}

/** The same in small steps, so it can be spread over several frames. The kind is decided first, so it stays as common as it should be. Then a few are drawn up, and the first fair one is used. */
export function* tryDefenses(play: number, seed: number, setup: Setup = {}): Generator<undefined, Plan> {
  const roll = dice(seed * 31 + play)
  // Expecting a run, they leave one safety deep at most.
  const names = setup.crowded ? (dice(seed * 59 + play)() < FAIR.crowded.man ? ["man" as const] : callsIn("blitz")) : callsIn(familyFor(play, seed))
  const first = names[Math.floor(roll() * names.length)]
  const [low, high] = MODES[setup.mode ?? "hard"].share.map((share) => share + (setup.crowded ? FAIR.crowded.more : 0))
  let closest: { plan: Plan; off: number } | null = null
  const watch = setup.watch ?? []
  // Every route gets its turn to be the answer. Without this, the short ones nearly always are.
  const free = [0, 1, 2].filter((receiver) => !watch.includes(receiver))
  const featured = free[Math.floor(roll() * free.length)]
  const tries = watch.length ? FAIR.watchedTries : FAIR.tries
  for (let i = 0; i < tries; i++) {
    // One call gets a good chance before the others like it, so none of them is rare.
    const call = i < tries * FAIR.sameCall ? first : names[Math.floor(roll() * names.length)]
    if (i) yield
    const plan = setUp(play, call, Math.floor(roll() * 1e9), setup)
    // Whoever is being taken away comes first, and rules out most of them cheaply.
    if (closest && watch.length && opening(plan, watch) * 0.15 >= closest.off) continue
    const { moments, clear, share, winners, wins } = openness(plan)
    // Someone always has to be locked down.
    const given = watch.reduce((sum, receiver) => sum + wins[receiver], 0)
    const off =
      (winners === 3 ? 0.5 : 0) +
      Math.max(0, FAIR.clear - clear) * 4 +
      given * 0.15 +
      Math.max(0, FAIR.featured - wins[featured]) * 0.08 +
      Math.max(0, Math.max(...wins) - FAIR.tooEasy) * 0.04 +
      Math.max(0, FAIR.moments - moments) / 5 + Math.max(0, low - share) + Math.max(0, share - high)
    if (off === 0) return plan
    if (!closest || off < closest.off) closest = { plan, off }
  }
  return closest!.plan
}
