// Every number worth tuning is here. Distances are yards, times are seconds.
// x runs sideways (0 is the middle), z runs downfield from the line of scrimmage, y is up.

export const FIELD = { halfWidth: 26.65, length: 100, endZone: 10 }

export const THROW = {
  gravity: 10.73, // 9.81 m/s^2 in yards
  releaseHeight: 2,
  catchHeight: 1.3,
  minDistance: 4,
  maxDistance: 55,
  minAngle: 12, // degrees, for the shortest throw
  maxAngle: 42, // degrees, for the longest
  maxAim: 50, // degrees to either side
  fullDrag: 0.35, // share of the screen height that means full power
  cancelDrag: 0.04, // a smaller drag cancels the throw
}

// The camera for a wide screen and a tall one. Anything in between is a blend.
export const VIEW = {
  wide: { aspect: 1.4, fov: 70, back: 1 },
  tall: { aspect: 0.5, fov: 95, back: 4 },
  widestRoute: { x: 25, z: 10 }, // the outside receiver's out, which must stay on screen
  margin: 0.93, // share of the screen width that routes may use
}

export const CATCH = {
  radius: 2.2, // a receiver this close can reach the ball
  contestRadius: 1.8, // a defender this close makes the catch harder
  openChance: 0.96,
  edgePenalty: 0.35, // lost at the very edge of the reach
  contestPenalty: 0.5, // lost with a defender right on the ball
  interceptionChance: 0.3, // at most, when only a defender can reach it
}

export const PLAYERS = {
  receiverSpeed: 8,
  defenderSpeed: 7.6,
  defenderReaction: 0.35, // how far behind the receiver's moves a defender is
  cushion: 1.5, // starting gap
  breakDelay: 0.8, // after the throw, before a defender goes for the ball
  breakSpeed: 2,
  yardsAfterCatch: 6, // at most, when wide open
}

export const DRIVE = {
  startLine: 25,
  downs: 4,
  yardsToGain: 10,
  runSeconds: 75,
  pocketSeconds: 3.6, // time before a sack on the first drive
  pocketDrop: 0.25, // less time after each touchdown
  minPocketSeconds: 2.2,
  sackYards: 6,
}

export const SCORE = {
  perYard: 10,
  touchdown: 500,
  streakBonus: 25, // for each completion in a row
  maxStreak: 8,
}
