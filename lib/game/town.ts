// The town: where everything is, what can be walked on, and how to get there.
// Everything is measured in tiles. x runs right, y runs down.

export interface Tile {
  x: number
  y: number
}

export type PlaceId = "stadium" | "lumaurel" | "flexspotff" | "zf" | "workshop" | "house" | "mail"

export interface Place extends Tile {
  id: PlaceId
  width: number
  height: number
  sign: string
  name: string // in the menu
  action: string // on the button at the door
}

export const TOWN = { width: 32, height: 26 }

export const PLACES: Place[] = [
  { id: "stadium", x: 10, y: 1, width: 12, height: 7, sign: "STADIUM", name: "Stadium: play football", action: "Play football" },
  { id: "lumaurel", x: 2, y: 8, width: 6, height: 4, sign: "LUMAUREL", name: "Lumaurel: my finance app", action: "See Lumaurel" },
  { id: "flexspotff", x: 24, y: 8, width: 6, height: 4, sign: "FLEXSPOT", name: "FlexspotFF: fantasy football", action: "See FlexspotFF" },
  { id: "zf", x: 2, y: 16, width: 6, height: 4, sign: "ZF", name: "ZF: vehicle software", action: "See my work at ZF" },
  { id: "house", x: 10, y: 16, width: 4, height: 4, sign: "ARSH", name: "Arsh's house: experience and skills", action: "Meet Arsh" },
  { id: "mail", x: 18, y: 16, width: 4, height: 4, sign: "MAIL", name: "Post office: contact me", action: "Send me a message" },
  { id: "workshop", x: 24, y: 16, width: 6, height: 4, sign: "WORKSHOP", name: "Workshop: smaller projects", action: "See smaller projects" },
]

export const START: Tile = { x: 16, y: 13 } // with both the way to the stadium and Arsh's house in view
export const COACH: Tile = { x: 18.5, y: 10.5 }
export const POND = { x: 3, y: 22, width: 5, height: 2 }
export const PLAYER = { speed: 6, radius: 0.3, reach: 1.3 }

/** Paths: the main street, two side streets, and a step at every door. */
const ROADS = [
  { x: 15, y: 8, width: 2, height: 14 },
  { x: 2, y: 12, width: 28, height: 2 },
  { x: 2, y: 20, width: 28, height: 2 },
]

const TREES = new Set<string>()
for (let x = 0; x < TOWN.width; x++) for (const y of [0, TOWN.height - 1]) TREES.add(`${x},${y}`)
for (let y = 0; y < TOWN.height; y++) for (const x of [0, TOWN.width - 1]) TREES.add(`${x},${y}`)
for (const spot of ["3,3", "6,2", "8,5", "4,5", "24,2", "27,4", "23,5", "29,3", "9,9", "22,9", "3,14", "9,15", "12,14", "19,15", "23,14", "28,14", "11,23", "13,24", "20,24", "23,23", "28,23"])
  TREES.add(spot)

const inside = (box: { x: number; y: number; width: number; height: number }, x: number, y: number) =>
  x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height

export const trees: Tile[] = [...TREES].map((key) => {
  const [x, y] = key.split(",").map(Number)
  return { x, y }
})
export const isRoad = (x: number, y: number) => ROADS.some((road) => inside(road, x, y))
export const placeAt = (x: number, y: number) => PLACES.find((place) => inside(place, x, y))

/** The spot just outside a place's door. */
export const doorOf = (place: Place): Tile => ({ x: place.x + place.width / 2, y: place.y + place.height + 0.5 })

export function isBlocked(x: number, y: number) {
  const tx = Math.floor(x)
  const ty = Math.floor(y)
  return (
    !inside({ x: 0, y: 0, ...TOWN }, tx, ty) ||
    TREES.has(`${tx},${ty}`) ||
    inside(POND, tx, ty) ||
    placeAt(tx, ty) !== undefined ||
    (tx === Math.floor(COACH.x) && ty === Math.floor(COACH.y))
  )
}

function fits({ x, y }: Tile) {
  const r = PLAYER.radius
  return !isBlocked(x - r, y - r) && !isBlocked(x + r, y - r) && !isBlocked(x - r, y + r) && !isBlocked(x + r, y + r)
}

/** Moves the player, sliding along walls. dx and dy point the way to go. */
export function move(from: Tile, dx: number, dy: number, seconds: number): Tile {
  const length = Math.max(1, Math.hypot(dx, dy))
  const step = PLAYER.speed * Math.min(seconds, 0.05) // a slow frame can't jump through a wall
  const across = { x: from.x + (dx / length) * step, y: from.y }
  const at = fits(across) ? across : from
  const down = { x: at.x, y: at.y + (dy / length) * step }
  return fits(down) ? down : at
}

export function placeNear(player: Tile): Place | null {
  const near = PLACES.find((place) => {
    const door = doorOf(place)
    return Math.hypot(door.x - player.x, door.y - player.y) <= PLAYER.reach
  })
  return near ?? null
}

/** The shortest walk between two spots, as tile centers, or null if there isn't one. */
export function findPath(from: Tile, to: Tile): Tile[] | null {
  const key = (x: number, y: number) => y * TOWN.width + x
  const start = { x: Math.floor(from.x), y: Math.floor(from.y) }
  const end = { x: Math.floor(to.x), y: Math.floor(to.y) }
  if (isBlocked(end.x, end.y)) return null

  const cameFrom = new Map<number, Tile | null>([[key(start.x, start.y), null]])
  const queue = [start]
  while (queue.length) {
    const at = queue.shift()!
    if (at.x === end.x && at.y === end.y) {
      const path: Tile[] = []
      for (let step: Tile | null = at; step; step = cameFrom.get(key(step.x, step.y)) ?? null)
        path.unshift({ x: step.x + 0.5, y: step.y + 0.5 })
      return path.length > 1 ? path.slice(1) : path
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { x: at.x + dx, y: at.y + dy }
      if (isBlocked(next.x, next.y) || cameFrom.has(key(next.x, next.y))) continue
      cameFrom.set(key(next.x, next.y), at)
      queue.push(next)
    }
  }
  return null
}
