// Every number worth tuning is here. Distances are yards, times are seconds.
// x runs sideways (0 is the middle), z runs downfield from the line of scrimmage, y is up.

export const FIELD = { halfWidth: 26.65, length: 100, endZone: 10 }

export const THROW = {
  gravity: 10.73, // 9.81 m/s^2 in yards
  releaseHeight: 2,
  catchHeight: 1.3,
  bulletHold: 0.22, // holding this long turns a lob into a bullet
  hurried: 0.8, // share of the pocket time after which throws start to fall short
  hurriedYards: 2.5, // short, at the last moment
}

// A tap is a lob and a hold is a bullet. flight time is base + distance * perYard.
export const PASSES = {
  bullet: { base: 0.08, perYard: 0.038, reach: 32, readTime: 0.4 }, // fast and flat, so defenders in the way can get it
  lob: { base: 0.55, perYard: 0.036, reach: 56, readTime: 0.9 }, // over everyone, but defenders have time to get there
}

// The camera for a wide screen and a tall one. Anything in between is a blend.
export const VIEW = {
  eye: 2.15, // a tall quarterback's eyes, just over a crouched line
  watch: 4.6, // rises to here once the ball is away, so a blocker can't hide the catch
  wide: { aspect: 1.4, fov: 60, back: 2, spread: 0.68, turn: 34 }, // back is yards behind the quarterback; turn is how far you can look to each side, in degrees
  tall: { aspect: 0.5, fov: 88, back: 6.5, spread: 0.42, turn: 40 },
}

// The rule of thumb: generous when the receiver can reach the ball, harsh when only a defender can.
export const CATCH = {
  adjustSpeed: 4, // how fast the intended receiver can leave the route for the ball
  maxAdjust: 2.4, // yards, at most
  easyReach: 0.5, // a ball this close after adjusting is a sure catch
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
  yardsAfterCatch: 12, // at most, when wide open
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
  good: 5, // yards that make a scramble worth remembering
  expected: { times: 2, of: 6 }, // good ones, out of the last few plays, before they expect it
}

// Each mode stays the same for the whole run. Easy shows who's open and has slower defenders. Hard is the full defense, with nothing to help you read it.
// share is how many of all possible throws are good ones, from least to most.
export const MODES = {
  easy: { colors: true, speed: -0.3, ballSpeed: -0.4, react: 0.12, share: [0.34, 0.6] },
  hard: { colors: false, speed: 0.05, ballSpeed: 0.1, react: -0.02, share: [0.28, 0.54] },
}
export type Mode = keyof typeof MODES

// On easy, green has to stay true this long, so there is time to react to it.
export const GREEN_LASTS = 0.4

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
  featured: 3, // checks out of 20 that the play's featured receiver should be open, so every route gets its turn
  tooEasy: 11, // and more than this for anyone is open too long
  watchedTries: 48, // when there is someone to take away too
}

export const DRIVE = {
  startLine: 25,
  downs: 4,
  yardsToGain: 10,
  runSeconds: 75,
  pocketSeconds: 2.9, // time before a sack
  blitzPocket: 0.7, // share of the time you get against a blitz
  sackYards: 6,
  huddleSeconds: 2, // off the clock after every play
  interceptionSeconds: 15, // lost off the clock
}

export const SCORE = {
  perYard: 10,
  touchdown: 500,
  streakBonus: 0.1, // more for the yards, for each completion in a row after the first
  maxStreak: 6,
  bigPlay: 100,
  bigPlayYards: 15,
}
