import { describe, expect, it } from "vitest"
import { SPRITE, spriteRows } from "./sprites"
import { doorOf, findPath, isBlocked, move, PLACES, placeNear, PLAYER, START } from "./town"

describe("the town", () => {
  it("lets the player walk to every door and use it", () => {
    for (const place of PLACES) {
      const path = findPath(START, doorOf(place))
      expect(path, place.id).not.toBeNull()
      let at = START
      for (const step of path!) {
        for (let i = 0; i < 40 && Math.hypot(step.x - at.x, step.y - at.y) > 0.12; i++) {
          const pull = 1 / (PLAYER.speed * 0.016)
          at = move(at, (step.x - at.x) * pull, (step.y - at.y) * pull, 0.016)
        }
        expect(Math.hypot(step.x - at.x, step.y - at.y), place.id).toBeLessThan(0.13)
      }
      expect(placeNear(at)?.id).toBe(place.id)
    }
  })
  it("starts on open ground with nothing to open", () => {
    expect(isBlocked(START.x, START.y)).toBe(false)
    expect(placeNear(START)).toBeNull()
  })
  it("stops at walls and the edge of town, even on a slow frame", () => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]]) {
      let at = START
      for (let i = 0; i < 500; i++) at = move(at, dx, dy, 10)
      expect(isBlocked(at.x, at.y)).toBe(false)
    }
  })
  it("has no path into a building", () => {
    expect(findPath(START, { x: 12, y: 3 })).toBeNull()
  })
})

describe("sprites", () => {
  it("are all the same size", () => {
    for (const facing of ["up", "down", "left", "right"] as const)
      for (const frame of [0, 1, 2] as const) {
        const rows = spriteRows(facing, frame)
        expect(rows).toHaveLength(SPRITE.height)
        for (const row of rows) expect(row, `${facing} ${frame}: ${row}`).toMatch(new RegExp(`^[.KHWSGJP]{${SPRITE.width}}$`))
      }
  })
})
