import { isRoad, type Place, PLACES, POND, TOWN } from "./town"

// Draws the ground and buildings once. Trees and people are drawn every frame on top.

export const TILE = 16

type Ctx = CanvasRenderingContext2D

const rect = (ctx: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

/** The same "random" number for the same spot every time. */
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

export function label(ctx: Ctx, font: string, text: string, x: number, y: number, color: string, shadow = "#0d1020") {
  ctx.font = `8px ${font}`
  ctx.textBaseline = "top"
  const left = Math.round(x - ctx.measureText(text).width / 2)
  ctx.fillStyle = shadow
  ctx.fillText(text, left + 1, y + 1)
  ctx.fillStyle = color
  ctx.fillText(text, left, y)
}

interface Style {
  roof: [string, string]
  wall: [string, string]
  sign: string
}

const STYLES: Record<Exclude<Place["id"], "stadium">, Style> = {
  lumaurel: { roof: ["#c98a1b", "#a86f12"], wall: ["#efe3c8", "#d8c7a2"], sign: "#7a4d08" },
  flexspotff: { roof: ["#7b3fb5", "#622f94"], wall: ["#d9cdf0", "#bfafe0"], sign: "#45206b" },
  zf: { roof: ["#2f6fd0", "#2458a8"], wall: ["#c5cfdd", "#a9b6c8"], sign: "#173f7d" },
  workshop: { roof: ["#c4552f", "#a34223"], wall: ["#d9b38a", "#c39a6f"], sign: "#6d2811" },
  house: { roof: ["#12967f", "#0d7a68"], wall: ["#f2ead9", "#dccfb4"], sign: "#0b4f44" },
  mail: { roof: ["#cf3350", "#ab2540"], wall: ["#eef0f5", "#d3d8e3"], sign: "#7a1228" },
}

function windowAt(ctx: Ctx, x: number, y: number, w = 12, h = 10) {
  rect(ctx, "#0d1020", x, y, w, h)
  rect(ctx, "#ffe08a", x + 1, y + 1, w - 2, h - 2)
  rect(ctx, "#fff4cc", x + 1, y + 1, w - 2, 2)
  rect(ctx, "#e9b95a", x + 1, y + h - 3, w - 2, 2)
  rect(ctx, "#0d1020", x + w / 2 - 0.5, y + 1, 1, h - 2)
}

/** Flowers in a box under a window. */
function flowerBox(ctx: Ctx, x: number, y: number, w: number) {
  rect(ctx, "#0d1020", x - 1, y, w + 2, 5)
  rect(ctx, "#8a5a33", x, y + 1, w, 3)
  for (let i = 0; i < w; i += 2) rect(ctx, ["#ff7d9c", "#4fb35c", "#ffd166", "#4fb35c"][(i / 2) % 4], x + i, y - 1, 2, 2)
}

/** A leafy bush against a wall. */
function bush(ctx: Ctx, x: number, floor: number) {
  rect(ctx, "#12331c", x + 1, floor - 8, 10, 9)
  rect(ctx, "#12331c", x, floor - 6, 12, 7)
  rect(ctx, "#26743a", x + 1, floor - 6, 10, 6)
  rect(ctx, "#38954a", x + 2, floor - 7, 7, 4)
  rect(ctx, "#5cb766", x + 3, floor - 6, 2, 1)
  rect(ctx, "#5cb766", x + 7, floor - 4, 2, 1)
}

function drawBuilding(ctx: Ctx, font: string, place: Place) {
  const { roof, wall, sign } = STYLES[place.id as keyof typeof STYLES]
  const x = place.x * TILE
  const y = place.y * TILE
  const w = place.width * TILE
  const h = place.height * TILE
  const eave = y + 28
  const middle = x + w / 2
  const floor = y + h

  rect(ctx, "rgba(8,20,12,0.22)", x + 4, floor + 3, w, 4)
  rect(ctx, "rgba(8,20,12,0.35)", x + 3, floor, w - 2, 4)
  rect(ctx, "#0d1020", x + 2, y + 4, w - 4, h - 4)
  // Wall
  rect(ctx, wall[0], x + 3, eave, w - 6, floor - eave - 1)
  for (let row = eave + 5; row < floor - 2; row += 6) rect(ctx, wall[1], x + 3, row, w - 6, 1)
  // Roof, wider than the wall
  rect(ctx, "#0d1020", x, y + 1, w, 28)
  for (let row = 0; row < 26; row++) {
    rect(ctx, row % 6 < 4 ? roof[0] : roof[1], x + 1, y + 2 + row, w - 2, 1)
    if (row % 6 === 5) for (let i = (row % 12) + 2; i < w - 4; i += 12) rect(ctx, roof[1], x + i, y - 2 + row, 1, 4)
  }
  rect(ctx, "rgba(255,255,255,0.25)", x + 1, y + 2, w - 2, 2)
  rect(ctx, "rgba(8,16,24,0.3)", x + 3, eave + 1, w - 6, 3)
  // Shade down the far side, and stones along the bottom
  rect(ctx, "rgba(8,16,24,0.16)", x + w - 24, y + 2, 23, 26)
  rect(ctx, "rgba(8,16,24,0.14)", x + w - 14, eave + 1, 11, floor - eave - 2)
  for (let i = 0; i < w - 8; i += 7) rect(ctx, i % 2 ? "#8b93a3" : "#a3abba", x + 3 + i, floor - 5, 6, 4)

  // Sign
  const signWidth = Math.min(w - 4, place.sign.length * 8 + 10)
  rect(ctx, "#0d1020", middle - signWidth / 2 - 1, y + 9, signWidth + 2, 15)
  rect(ctx, sign, middle - signWidth / 2, y + 10, signWidth, 13)
  label(ctx, font, place.sign, middle, y + 13, "#ffffff")

  // Door
  if (place.id === "zf") {
    rect(ctx, "#0d1020", middle - 17, floor - 26, 34, 26)
    for (let row = 0; row < 24; row += 4) rect(ctx, row % 8 ? "#8893a5" : "#a4aec0", middle - 16, floor - 25 + row, 32, 3)
    rect(ctx, "#ffd166", middle - 16, floor - 3, 32, 2)
  } else {
    rect(ctx, "#0d1020", middle - 8, floor - 22, 16, 22)
    rect(ctx, "#7a4a26", middle - 7, floor - 21, 14, 21)
    rect(ctx, "#93602f", middle - 5, floor - 19, 4, 8)
    rect(ctx, "#93602f", middle + 1, floor - 19, 4, 8)
    rect(ctx, "#ffd166", middle + 4, floor - 9, 2, 2)
  }

  // What makes each one different
  if (place.id === "lumaurel") {
    for (const px of [x + 8, x + 27, x + w - 33, x + w - 14]) {
      rect(ctx, "#0d1020", px - 1, eave + 3, 8, floor - eave - 3)
      rect(ctx, "#fffaf0", px, eave + 4, 6, floor - eave - 5)
      rect(ctx, "#d8c7a2", px + 4, eave + 4, 2, floor - eave - 5)
    }
  } else if (place.id === "mail") {
    windowAt(ctx, x + 7, eave + 9, 14)
    rect(ctx, "#0d1020", x + w - 20, floor - 18, 12, 18)
    rect(ctx, "#2f6fd0", x + w - 19, floor - 17, 10, 14)
    rect(ctx, "#0d1020", x + w - 17, floor - 13, 6, 2)
  } else {
    windowAt(ctx, x + 7, eave + 10)
    windowAt(ctx, x + w - 19, eave + 10)
    if (place.id !== "zf") {
      flowerBox(ctx, x + 7, eave + 21, 12)
      flowerBox(ctx, x + w - 19, eave + 21, 12)
    }
    if (place.width > 4 && place.id !== "zf") {
      windowAt(ctx, x + 23, eave + 10)
      windowAt(ctx, x + w - 35, eave + 10)
    }
  }
  bush(ctx, x + 2, floor)
  bush(ctx, x + w - 14, floor)
  if (place.id === "house") {
    rect(ctx, "#0d1020", x + w - 15, y - 5, 9, 10)
    rect(ctx, "#a3543b", x + w - 14, y - 4, 7, 9)
  }
}

const FANS = ["#00c9ae", "#12657f", "#f4f4f4", "#ffd166", "#e0245e", "#a9683f", "#e8c39e"]

function drawStadium(ctx: Ctx, font: string, place: Place) {
  const x = place.x * TILE
  const y = place.y * TILE
  const w = place.width * TILE
  const h = place.height * TILE
  const wall = y + h - 34

  rect(ctx, "rgba(8,20,12,0.35)", x + 4, y + h, w - 4, 5)
  // The bowl, with clipped corners
  const bowl = (color: string, inset: number, corner: number) => {
    for (let row = inset; row < h - inset - 6; row++) {
      const cut = Math.max(0, corner - (row - inset))
      rect(ctx, color, x + inset + cut, y + row, w - (inset + cut) * 2, 1)
    }
  }
  bowl("#0d1020", 0, 12)
  bowl("#8d97ad", 1, 12)
  bowl("#3b4360", 5, 10)
  // Fans
  for (let row = 8; row < 78; row += 4)
    for (let col = 10; col < w - 10; col += 4) {
      const n = noise(col, row)
      if (n > 0.12) rect(ctx, FANS[Math.floor(n * 97) % FANS.length], x + col + ((row / 4) % 2), y + row, 2, 3)
    }
  // The field, seen from above
  const fx = x + 34
  const fw = w - 68
  rect(ctx, "#0d1020", fx - 2, y + 24, fw + 4, 46)
  for (let i = 0; i < 12; i++) {
    const end = i === 0 || i === 11
    rect(ctx, end ? (i ? "#c22358" : "#0fa892") : i % 2 ? "#3f9e4a" : "#358c40", fx + (i * fw) / 12, y + 26, fw / 12 + 1, 42)
    if (i) rect(ctx, "#e8f5e9", fx + (i * fw) / 12, y + 26, 1, 42)
  }

  // Front wall
  rect(ctx, "#0d1020", x, wall - 1, w, 35)
  rect(ctx, "#c3cbd9", x + 1, wall, w - 2, 33)
  rect(ctx, "#e6ebf3", x + 1, wall, w - 2, 3)
  rect(ctx, "#12657f", x + 1, wall + 5, w - 2, 2)
  for (let i = 8; i < w - 16; i += 18) {
    if (Math.abs(i + 5 - w / 2) < 34) continue
    rect(ctx, "#0d1020", x + i, wall + 14, 11, 19)
    rect(ctx, "#2b3350", x + i + 1, wall + 15, 9, 18)
    rect(ctx, "#ffe08a", x + i + 3, wall + 18, 5, 5)
  }
  // Gate and sign
  const middle = x + w / 2
  rect(ctx, "#0d1020", middle - 20, wall + 9, 40, 25)
  rect(ctx, "#1c6b34", middle - 18, wall + 11, 36, 23)
  rect(ctx, "#2f9447", middle - 18, wall + 22, 36, 12)
  rect(ctx, "#e8f5e9", middle - 1, wall + 22, 2, 12)
  rect(ctx, "#0d1020", middle - 40, wall - 12, 80, 19)
  rect(ctx, "#00c9ae", middle - 39, wall - 11, 78, 17)
  rect(ctx, "#0b2b38", middle - 37, wall - 9, 74, 13)
  label(ctx, font, place.sign, middle, wall - 6, "#ffd166")

  // Lights
  for (const lx of [x + 5, x + w - 19]) {
    rect(ctx, "#0d1020", lx + 5, y - 4, 4, 38)
    rect(ctx, "#8d97ad", lx + 6, y - 4, 2, 38)
    rect(ctx, "#0d1020", lx, y - 14, 14, 11)
    for (let i = 0; i < 6; i++) rect(ctx, "#fff6c9", lx + 1 + (i % 3) * 4, y - 13 + Math.floor(i / 3) * 5, 4, 4)
  }
}

export function drawTown(font: string) {
  const canvas = document.createElement("canvas")
  canvas.width = TOWN.width * TILE
  canvas.height = TOWN.height * TILE
  const ctx = canvas.getContext("2d")!

  for (let y = 0; y < TOWN.height; y++) {
    for (let x = 0; x < TOWN.width; x++) {
      const px = x * TILE
      const py = y * TILE
      const n = noise(x, y)
      if (isRoad(x, y)) {
        rect(ctx, "#dcc08a", px, py, TILE, TILE)
        for (let i = 0; i < 5; i++) rect(ctx, i % 2 ? "#e4cb98" : "#d3b57d", px + noise(x + i, y) * 14, py + noise(x, y + i) * 14, 2, 1)
        if (n > 0.4) rect(ctx, "#c9aa70", px + n * 11, py + noise(y, x) * 12, 3, 2)
        if (n < 0.3) rect(ctx, "#ecd5a6", px + n * 30, py + 9, 2, 1)
        if (!isRoad(x, y - 1)) rect(ctx, "#a88a55", px, py, TILE, 2)
        if (!isRoad(x, y + 1)) rect(ctx, "#a88a55", px, py + TILE - 1, TILE, 1)
        if (!isRoad(x - 1, y)) rect(ctx, "#a88a55", px, py, 1, TILE)
        if (!isRoad(x + 1, y)) rect(ctx, "#a88a55", px + TILE - 1, py, 1, TILE)
        // Grass creeping over the edges, so the path doesn't look cut out with scissors
        for (let i = 0; i < TILE; i += 2) {
          const long = Math.floor(noise(px + i, py) * 3)
          const blade = i % 4 ? "#3f9448" : "#4aa552"
          if (!isRoad(x, y - 1)) rect(ctx, blade, px + i, py, 2, long)
          if (!isRoad(x, y + 1)) rect(ctx, blade, px + i, py + TILE - long, 2, long)
          if (!isRoad(x - 1, y)) rect(ctx, blade, px, py + i, long, 2)
          if (!isRoad(x + 1, y)) rect(ctx, blade, px + TILE - long, py + i, long, 2)
        }
        continue
      }
      // Mown grass, striped like a field
      rect(ctx, Math.floor(x / 2) % 2 ? "#4aa552" : "#439b4b", px, py, TILE, TILE)
      for (let i = 0; i < 7; i++) rect(ctx, i % 2 ? "rgba(140,214,120,0.28)" : "rgba(24,84,44,0.22)", px + noise(x + i * 3, y) * 15, py + noise(x, y + i * 3) * 15, i % 3 ? 1 : 2, 1)
      if (n > 0.55) {
        const gx = px + 2 + n * 9
        const gy = py + 3 + noise(y, x) * 9
        rect(ctx, "#2f7f3b", gx, gy, 1, 3)
        rect(ctx, "#2f7f3b", gx + 2, gy + 1, 1, 2)
      }
      if (n < 0.07) {
        rect(ctx, n < 0.035 ? "#ffd166" : "#ff9ec0", px + 6, py + 6, 3, 3)
        rect(ctx, "#ffffff", px + 7, py + 7, 1, 1)
      }
    }
  }

  // Pond
  const pond = { x: POND.x * TILE, y: POND.y * TILE, w: POND.width * TILE, h: POND.height * TILE }
  const shape = (color: string, inset: number, drop = 0) => {
    for (let row = inset; row < pond.h - inset; row++) {
      const cut = Math.max(0, 7 - (row - inset), 7 - (pond.h - inset - 1 - row))
      rect(ctx, color, pond.x + inset + cut, pond.y + row + drop, pond.w - (inset + cut) * 2, 1)
    }
  }
  shape("#2f7f3b", 0)
  shape("#d9c08c", 1)
  shape("#2468a8", 3)
  shape("#3a8fd6", 4, 1)
  // Lily pads and stones
  for (const [lx, ly] of [[0.22, 0.62], [0.3, 0.72], [0.74, 0.34]]) {
    rect(ctx, "#1f6b38", pond.x + pond.w * lx, pond.y + pond.h * ly, 7, 4)
    rect(ctx, "#4fb35c", pond.x + pond.w * lx + 1, pond.y + pond.h * ly, 5, 3)
    rect(ctx, "#ffb3cf", pond.x + pond.w * lx + 3, pond.y + pond.h * ly, 2, 2)
  }
  for (const [sx, sy] of [[0.08, 0.2], [0.9, 0.7]]) {
    rect(ctx, "#6e7788", pond.x + pond.w * sx - 3, pond.y + pond.h * sy, 7, 5)
    rect(ctx, "#a9b2c2", pond.x + pond.w * sx - 2, pond.y + pond.h * sy, 4, 2)
  }

  for (const place of PLACES) (place.id === "stadium" ? drawStadium : drawBuilding)(ctx, font, place)
  return canvas
}

/** One tree, taller than its tile. */
export function drawTree() {
  const canvas = document.createElement("canvas")
  canvas.width = 20
  canvas.height = 26
  const ctx = canvas.getContext("2d")!
  rect(ctx, "rgba(8,20,12,0.35)", 3, 22, 14, 4)
  rect(ctx, "#0d1020", 7, 16, 6, 9)
  rect(ctx, "#7a4a26", 8, 16, 4, 8)
  const rows = [6, 10, 14, 16, 18, 18, 20, 20, 20, 20, 20, 18, 18, 16, 14, 10]
  rows.forEach((width, i) => rect(ctx, "#12331c", 10 - width / 2, i + 1, width, 1))
  rows.slice(0, -1).forEach((width, i) => rect(ctx, "#26743a", 11 - width / 2, i + 2, width - 2, 1))
  rows.slice(0, 9).forEach((width, i) => rect(ctx, "#38954a", 11 - width / 2, i + 2, width - 6, 1))
  // Clumps of leaves: light on the upper left, dark underneath
  for (const [x, y, w] of [[6, 3, 5], [3, 7, 4], [9, 7, 3], [5, 11, 3]]) {
    rect(ctx, "#5cb766", x, y, w, 2)
    rect(ctx, "#8ad67f", x + 1, y, 2, 1)
  }
  for (const [x, y, w] of [[12, 5, 3], [14, 9, 3], [8, 13, 4], [12, 13, 4], [4, 14, 3]]) rect(ctx, "#1b5a2e", x, y, w, 2)
  rect(ctx, "#93602f", 8, 18, 1, 6)
  return canvas
}

const CLOUDS = [{ y: 40, w: 110, speed: 5 }, { y: 170, w: 80, speed: 7 }, { y: 290, w: 130, speed: 4 }]

/** Glints on the pond, under anyone walking by. cam is the top left corner of the screen in town pixels. */
export function drawWater(ctx: Ctx, cam: Point, time: number) {
  const pond = { x: POND.x * TILE, y: POND.y * TILE, w: POND.width * TILE, h: POND.height * TILE }
  for (let i = 0; i < 6; i++) {
    const phase = (time * 0.35 + noise(i, 5)) % 1
    const long = Math.round(Math.sin(phase * Math.PI) * 12)
    const x = pond.x + 14 + noise(i, 1) * (pond.w - 42)
    const y = pond.y + 9 + ((i * 7) % Math.max(1, pond.h - 18))
    rect(ctx, i % 2 ? "#6bb8ee" : "#a5dcff", x + phase * 5 - cam.x, y - cam.y, long, 1)
  }
}

interface Point {
  x: number
  y: number
}

/** What moves above the town: chimney smoke, flags, butterflies and the shadows of clouds. */
export function drawAir(ctx: Ctx, cam: Point, time: number) {
  const house = PLACES.find(({ id }) => id === "house")!
  for (let i = 0; i < 4; i++) {
    const age = (time * 0.4 + i / 4) % 1
    const size = 3 + Math.round(age * 4)
    ctx.globalAlpha = 0.55 * (1 - age)
    rect(ctx, "#eef0f5", (house.x + house.width) * TILE - 12 + Math.sin(age * 5 + i) * 3 - cam.x, house.y * TILE - 7 - age * 22 - cam.y, size, size)
  }
  ctx.globalAlpha = 1

  const stadium = PLACES.find(({ id }) => id === "stadium")!
  for (const [i, share] of [0.3, 0.7].entries()) {
    const x = Math.round((stadium.x + stadium.width * share) * TILE - cam.x)
    const y = (stadium.y + stadium.height) * TILE - 56 - cam.y
    rect(ctx, "#0d1020", x, y, 1, 22)
    for (let col = 0; col < 12; col++) {
      const wave = Math.round(Math.sin(time * 6 - col * 0.7 + i))
      rect(ctx, col % 6 < 3 ? "#ffd166" : "#00c9ae", x + 1 + col, y + 1 + wave, 1, 7)
    }
  }

  for (let i = 0; i < 5; i++) {
    const x = (noise(i, 9) * TOWN.width + Math.sin(time * 0.5 + i * 2) * 1.6) * TILE - cam.x
    const y = (noise(9, i) * TOWN.height + Math.cos(time * 0.8 + i) * 1.2) * TILE - cam.y
    const open = Math.floor(time * 8 + i) % 2
    const color = ["#ffd166", "#ff9ec0", "#ffffff"][i % 3]
    rect(ctx, "#0d1020", x, y, 1, 2)
    rect(ctx, color, x - 1 - open, y - 1, 1 + open, 2)
    rect(ctx, color, x + 1, y - 1, 1 + open, 2)
  }

  const across = TOWN.width * TILE + 300
  for (const { y, w, speed } of CLOUDS) {
    const x = ((time * speed + y * 3) % across) - 150 - cam.x
    for (const [dx, dy, share, tall] of [[0.15, 0, 0.5, 10], [0, 10, 1, 14], [0.2, 24, 0.65, 8]]) rect(ctx, "rgba(10,30,30,0.1)", x + w * dx, y + dy - cam.y, w * share, tall)
  }
}
