// Every number worth tuning is here. Distances are yards, times are seconds.
// x runs sideways (0 is the middle), z runs downfield from the line of scrimmage, y is up.

export const FIELD = { halfWidth: 26.65, length: 100, endZone: 10 }

export const THROW = {
  gravity: 10.73, // 9.81 m/s^2 in yards
  releaseHeight: 2,
  catchHeight: 1.3,
  bulletHold: 0.22, // holding this long turns a lob into a bullet
  hurried: 0.92, // share of the pocket time after which throws start to fall short. Later than anyone needs for a deep route
  // A deep lob to someone running downfield comes down in front of them, so they run under it and away from whoever is chasing.
  lead: { from: 13, full: 22, yards: 1.6 }, // starts at this many yards downfield, and is all there by full
  hurriedYards: 2.5, // short, at the last moment
  weak: { from: 15, chance: 0.05, yards: 4 }, // now and then a throw this many yards downfield just doesn't get there
}

// A tap is a lob and a hold is a bullet. flight time is base + distance * perYard.
export const PASSES = {
  bullet: { base: 0.08, perYard: 0.038, reach: 32, readTime: 0.4 }, // fast and flat, so defenders in the way can get it
  lob: { base: 0.55, perYard: 0.036, reach: 56, readTime: 0.9 }, // over everyone, but defenders have time to get there
}

// The camera for a wide screen and a tall one. Anything in between is a blend.
export const VIEW = {
  watch: 4.6, // rises to here once the ball is away, so a blocker can't hide the catch
  wide: { aspect: 1.4, fov: 66, eye: 2.15, back: 2, spread: 0.68, turn: 34 }, // back is yards behind the quarterback; turn is how far you can look to each side, in degrees. eye is a tall quarterback's eyes, just over a crouched line
  // Far enough back on an upright phone to see the outside receivers, and higher, since the line hides more from there
  tall: { aspect: 0.5, fov: 88, eye: 4.3, back: 10.8, spread: 0.42, turn: 40 },
  runner: 2.6, // the eyes of a running back, high enough to see the gaps over the line
  receiver: 2.3, // and of a receiver with the ball
}

// The rule of thumb: generous when the receiver can reach the ball, harsh when only a defender can.
export const CATCH = {
  adjustSpeed: 4, // how fast the intended receiver can leave the route for the ball
  maxAdjust: 2.4, // yards, at most
  easyReach: 0.5, // a ball this close after adjusting is a sure catch
  dive: 0.8, // from here on it's a diving catch, which ends the play
  reach: 1.5, // the longest dive; the chance fades to nothing here
  contestRadius: 1.6, // a defender this close can fight for the ball
  contestedChance: 0, // of a catch with a defender right on the ball
  interceptionChance: 0.2, // with the receiver there too
  loneInterceptionChance: 0.5, // with only the defender there
}

// A defender between the quarterback and the receiver, anywhere the ball is low enough to touch.
export const LANE = { reach: 1.1, height: 2.8, stealChance: 0.25, tipChance: 0.7 }

// An underthrown ball makes the receiver stop and come back, and the trailing
// defender runs right into it. These apply fully from fullAt yards short.
export const SHORT = {
  startAt: 0.75, // yards short before it matters
  fullAt: 2,
  adjust: 0.4, // share of the usual reach a receiver has coming back for the ball
  readTime: 0.2, // defenders see it early
  closeSpeed: 8,
  contestedChance: 0.1,
  interceptionChance: 0.5,
}

export const PLAYERS = {
  receiverSpeed: 6,
}

export const COVERAGE = {
  speed: 6.2, // a touch faster than receivers, who win with cuts instead
  accel: 16,
  grip: 4, // how hard a defender steers toward where they want to be
  inside: 0.9, // yards to the inside of a receiver
  off: 6, // yards deep when not pressing
  skill: [0.08, 0.41], // seconds to react to a cut, from the best defender to the worst
  bite: 2.4, // times slower to react to a double move in man coverage
  jam: 0.35, // seconds a receiver loses to a press
  ballSpeed: 6.1, // running at the ball once it's thrown
  over: 3, // yards a deep zone stays behind the deepest receiver in it
  shade: 0.4, // how far the safety leans, before the snap, toward a receiver the defense has learned to take away
  bites: 0.5, // seconds the linebacker and the safety wait for a run when they expect one
}

// The quarterback running with the ball
export const SCRAMBLE = {
  speed: 7, // a burst faster than the defenders
  tired: 4.8, // and what it fades to
  fade: [2, 3.6], // seconds into the run
  accel: 22,
  chaseAccel: 13, // defenders can't turn as sharply, so a cut can shake them
  lineSpeed: 4, // rushers, once they're off their blocks
  notice: 0.95, // seconds before defenders leave their receivers
  spyNotice: 0.1, // on hard, once they expect it
  shed: 1.5, // seconds before the first blocked rusher gets loose
  body: 0.7, // how close you can get to a blocker
  tackle: 0.8, // yards
  armTackle: 0.5, // by a rusher who is still blocked
  // tires is how many seconds sooner your legs go, so moves are worth saving for when someone is close.
  juke: { lasts: 0.22, speed: 9.5, fools: 2.3, dazed: 0.3, recharge: 1.8, tires: 0.7 }, // fools chasers within this many yards, who overrun it for this long
  spin: { lasts: 0.45, speed: 0.75, dazed: 1.1, recharge: 1.8, tires: 0.35 }, // speed is a share of the usual; anyone who grabs you falls off
  lunge: 0.2, // seconds of running that still count when a tackle carries you over the goal line
  stepUp: 0.7, // the share of full speed you go at through a hole in the line, when you only hold forward
  good: 5, // yards that make a scramble worth remembering
  expected: { times: 2, of: 6 }, // good ones, out of the last few plays, before they expect it
}

// A juke or a spin that fails looks the same, but the closest defender isn't fooled: he stays with the runner and makes the tackle as it ends.
export const READ = {
  near: 3, // yards away he can be
  speed: 12, // fast enough to keep up with a sidestep
}

// A receiver running after the catch: slower than the quarterback's burst, since everyone knows who has the ball.
export const CATCH_RUN = {
  speed: 4.8,
  tired: 4.1,
  fade: [0.9, 2.4],
  accel: 22,
  jog: 0.78, // the share of that speed the receiver runs at until the player steers
  chase: 1.2, // yards a second faster than defenders cover, so running straight isn't enough
  chaseAccel: 8.5, // slow enough to turn that a move leaves them behind
  chaseTired: 4.8, // the speed they fade to, so a runner who gets past everyone can go all the way
  brake: 20, // defenders slow down to make the tackle, which gives you a moment to do something
  lineSpeed: 4,
  body: 0.7,
  tackle: 0.8,
  armTackle: 0.5, // by someone who is being blocked
  wrapped: 1.2, // a defender this close when the ball arrives makes the tackle right there
  notice: 0.22, // seconds before defenders turn from the ball to the runner
  shed: 0.8, // and before the rushers turn around
  grace: { lasts: 0.6, room: 1.2, shoved: 0.2 }, // nobody can tackle you this soon, and you hold them this far off, then shove them back
  secure: 0.6, // before the first juke or spin
  lunge: 0.2, // seconds of running that still count when a tackle carries you over the goal line
  // One move at the right moment beats pressing them all the time. With nobody on their feet as near as whiff.near,
  // the move is wasted: the next one takes longer and the runner loses a step. Anyone this near already looms on the screen.
  // Pressed a little too soon, with someone within early yards, it takes only soon times as long.
  whiff: { near: 3, behind: 3.2, early: 6, soon: 1.8, recharge: 2.8, lasts: 0.6, speed: 0.55 },
  juke: { lasts: 0.22, speed: 9, forward: 0.4, fools: 2.1, dazed: 0.2, recharge: 2.2, tires: 0.7 }, // forward is the share of your speed upfield you keep
  spin: { lasts: 0.45, speed: 0.85, reach: 1.25, dazed: 1.25, recharge: 2.1, tires: 0.35 },
  cut: { near: 3.2, sharp: 1.5, dazed: 0.7, recharge: 3, burst: 1.3, lasts: 0.8 }, // a sharp turn right in front of someone, without a move, and the burst of speed it earns
  // Chasers guess up to lead seconds ahead, but believe a cut late, and unless they're behind, lose up to slip of their speed to it.
  // The last one stays deep yards deeper until the runner is close. Anyone right behind goes around to the side, flank yards over, and dives.
  pursuit: { lead: 0.9, deep: 4, close: 5, late: 0.33, slip: 0.9, flank: 1.3, dive: 1 },
  block: { speed: 6.4, sees: 16, lasts: 1.1, drive: 0.7, room: 0.75 }, // drive is how fast a held defender still moves; room is the space between bodies
  handover: { least: 0.25, most: 0.4, near: 8, far: 25 }, // seconds for the camera to reach the receiver: least from near yards away, and most from far
  slow: 0.25, // how fast the play goes at the start of that, as a share
}

// A handoff, up to the moment the back has the ball
// The kinds of run. gaps is how far from the center it goes, where 3 is around the end. at is seconds from the snap to the handoff.
// opens is how much more often the called gap opens. fooled is how much later the defense notices, unless they expect a run,
// and wide is the same when they have to find a way around the line. around is how much longer the line holds.
interface RunStyle { name: string; gaps: number[]; at: number; opens?: number; fooled?: number; wide?: number; around?: number }
const style = <Kind extends string>(runs: Record<Kind, RunStyle>) => runs
export const RUNS = style({
  inside: { name: "Inside run", gaps: [1, 2], at: 0.45 },
  outside: { name: "Outside run", gaps: [3], at: 0.45, wide: 0.2, around: 0.35 },
  draw: { name: "Draw", gaps: [1], at: 1.05, fooled: 0.25 }, // after pretending to pass
  dive: { name: "Dive", gaps: [1], at: 0.3, fooled: -0.2 }, // straight ahead at once, but everyone sees it coming
  power: { name: "Power", gaps: [2], at: 0.55, opens: 0.15 }, // the surest hole, but nobody is fooled
  counter: { name: "Counter", gaps: [2], at: 0.75, fooled: 0.2 }, // a step the wrong way first
  toss: { name: "Toss", gaps: [3], at: 0.6, wide: 0.25, around: 0.5 }, // all or nothing: already outside when the ball gets there
})

export const HANDOFF = {
  quick: 0.45, // seconds the back is on the move before getting the ball
  beside: 2.2, // yards to the side of the quarterback the back lines up
  aside: 3.6, // and on a pass, out of the way of the view
  run: 1.3, // and how far they've come by the time they get the ball
  depth: -5.3,
  fake: 1.1, // yards the back steps the wrong way on a counter
  toss: 0.3, // seconds a toss is in the air
  opens: { clear: 0.75, met: 0.45 }, // how often the called gap is the one that opens, without and with a linebacker in front of it
  opening: 0.8, // seconds a gap takes to open
  driving: 1.6, // and the line takes to push forward
  push: 0.8, // yards past where the ball was
  room: 1.5, // from the middle of an open gap to the blockers beside it
  tight: 1.15, // between the other blockers
  crowd: { linebacker: 0.62, safety: 0.9 }, // how close they come when they expect a run, as a share of the usual
}

// The running back with the ball. Like a receiver, but through traffic, and nobody waits to tackle.
export const BACK = {
  ...CATCH_RUN,
  grace: undefined,
  speed: 5.4,
  tired: 4.5,
  fade: [1.8, 3.4],
  jog: 0.85, // the share of that speed until the player steers
  chase: 0.5,
  chaseTired: { speed: 5.1, fade: [2.6, 4.4] }, // so getting past everyone can go a long way
  secure: 0.3,
  notice: [0.9, 0.15, 0.5], // seconds before the corners, the linebacker and the safety see who has it
  ready: 0.4, // sooner when they expect a run
  rushed: 0.75, // and the share of the time the line holds up then
  edge: 1, // yards inside an end who is guarding an edge where he goes after the runner
  slide: 2, // yards a second a runner stuck behind a lineman slides toward the open gap
  falls: 0.2, // seconds of running they still gain while being tackled
  shed: 1.5, // seconds the line holds the rushers
  expected: { times: { easy: 4, hard: 3 }, of: 5 }, // handoffs, out of the last few plays, before they crowd the line
}

// Each mode stays the same for the whole run. Easy has slower defenders. Hard is the full defense, which also learns.
// speed, ballSpeed and react are for covering a pass, and chasing is the same for going after a runner.
// chaseFade is when defenders tire on a run after a catch, in seconds. It's later on easy, where they start out slower.
// fails is how often the defender sees through a juke or a spin.
// tight is how much a defender next to the ball counts, for catches and interceptions. Open throws are always caught.
// arms is how many yards further they reach for a ball on its way past them.
// runs is for handoffs: how much less often the called gap opens, how many seconds sooner the defense sees who has the ball,
// the share of the usual time the line holds its blocks, how much of a draw or a counter's trick still works,
// and how much faster they chase the back.
// share is how many of all possible throws are good ones, from least to most.
export const MODES = {
  easy: { speed: -0.5, ballSpeed: -1.6, react: 0.2, chasing: { speed: -0.3, react: 0.12 }, chaseFade: [3.2, 5], fails: 0.1, tight: 0.35, arms: -0.4, runs: { opens: 0, sooner: 0, holds: 1, fooled: 1, chase: 0 }, share: [0.45, 0.7] },
  hard: { speed: 0.05, ballSpeed: 0.1, react: -0.02, chasing: { speed: 0.05, react: -0.02 }, chaseFade: [2.5, 4], fails: 0.2, tight: 1.5, arms: 0.4, runs: { opens: 0.1, sooner: 0.22, holds: 0.8, fooled: 0.2, chase: 0.1 }, share: [0.22, 0.46] },
}
export type Mode = keyof typeof MODES

// On hard, the defense takes away what has been working. Each rule is catches out of the last few.
export const SCOUT = {
  tape: 40, // catches they remember
  sameThrow: { catches: 2 }, // the same receiver on the same play
  sameReceiver: { catches: 4, of: 5 },
  sameRoute: { catches: 3, of: 8 },
}

// Plays are picked so there's always someone to find, but never everyone.
export const FAIR = {
  moments: 6, // tenths of the play, at least, with someone open
  clear: 0.65, // seconds, at least, that someone is open and has visible space around them
  space: 2, // yards to the nearest defender that look like space
  tries: 32,
  sameCall: 0.4, // share of the tries that stick to the first call
  featured: 3, // checks out of 20 that the play's featured receiver should be open, so every route gets its turn
  tooEasy: 11, // and more than this for anyone is open too long
  crowded: { man: 0.7, more: 0.22 }, // when they crowd the line for a run: how often it's man and not a blitz, and how many more throws are good ones
  watchedTries: 48, // when there is someone to take away too
}

// How often the ball comes loose, and it's always lost: on a tackle, on one right after a juke or a spin fails, and on a sack.
// Once nobody is left to beat, the run goes by faster, for the chasers too, so a long one isn't a long wait.
export const BREAKAWAY = { after: 0.25, full: 0.9, times: 1.55, from: 4 } // seconds in the clear before it starts and is all there, and yards past the line

export const FUMBLE = { tackle: 0.01, failed: 0.05, sack: 0.04 }

export const DRIVE = {
  startLine: 25,
  turnoverLine: 30, // where the next drive starts after losing the ball
  downs: 4,
  yardsToGain: 10,
  runSeconds: 135,
  pocketSeconds: 2.9, // time before a sack
  blitzPocket: 0.7, // share of the time you get against a blitz
  sackYards: 6,
  huddleSeconds: 2, // off the clock after every play
  // Off the clock instead of the huddle's
  sackSeconds: 5,
  turnoverSeconds: 15, // an interception, a fumble or a failed last down
}

export const SCORE = {
  perYard: 5,
  perHandoffYard: 15, // more, since handoffs gain less and use the clock the whole way
  touchdown: 1000,
  // What a bad play takes away, even below zero. A first down on a pass is worth about 75.
  sack: 25,
  failedFourth: 75,
  turnover: 100,
  streakBonus: 0.1, // more for the yards, for each completion in a row after the first
  maxStreak: 6,
  // A play's yards are worth this many times more. Only the best one counts, and touchdowns' own points stay the same.
  firstDown: 1.25,
  long: [{ yards: 50, times: 3 }, { yards: 25, times: 2 }, { yards: 10, times: 1.5 }],
}
