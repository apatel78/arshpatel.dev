import { FIELD } from "./config"
import { ballAt, type Point } from "./throw"
import type { Flight } from "./routes"
import { QB_DEPTH, viewFor } from "./view"

// First-person drawing without a 3D library: every point is scaled by its
// distance from the camera, and the grass is colored one pixel at a time.

type Ctx = CanvasRenderingContext2D

const FANS = ["#00c9ae", "#12657f", "#f4f4f4", "#ffd166", "#e0245e", "#a9683f", "#e8c39e", "#2b3350"]
const STANDS = { side: FIELD.halfWidth + 8, behind: 7, wall: 1.3, height: 17 } // yards
const PLAYER_HEIGHT = 2.3 // yards, helmet and outline included

export interface View {
  width: number
  height: number
  horizon: number
  focal: number
  x: number // how far the camera has moved sideways
  behind: number // yards from the camera to the line of scrimmage
  spread: number
  eye: number // camera height in yards
  turn: number // how far the head can turn, in radians
  yaw: number // where it's looking now: 0 is straight ahead, positive is right
}

export interface Spot {
  x: number
  y: number
  z: number
}

export function makeView(width: number, height: number): View {
  const { fov, back, eye, spread, turn } = viewFor(width / height)
  return {
    width,
    height,
    horizon: Math.round(height * (width < height ? 0.45 : 0.37)),
    focal: height / 2 / Math.tan((fov * Math.PI) / 360),
    x: 0,
    behind: QB_DEPTH + back,
    spread,
    eye,
    turn,
    yaw: 0,
  }
}

/** Where a point lands on screen. scale is pixels for each yard, or 0 if it's behind the camera. */
export function project(view: View, x: number, y: number, z: number) {
  const { yaw, focal, width, horizon, eye } = view
  const ahead = z + view.behind
  const right = x - view.x
  const depth = ahead * Math.cos(yaw) + right * Math.sin(yaw)
  const side = right * Math.cos(yaw) - ahead * Math.sin(yaw)
  const scale = depth > 0.8 ? focal / depth : 0
  return { x: width / 2 + side * scale, y: horizon + (eye - y) * scale, scale, depth }
}

/** The reverse: the point that far in front of the camera at a spot on screen. */
function unproject(view: View, x: number, y: number, depth: number): Spot {
  const { yaw, focal, width, horizon, eye, behind } = view
  const side = ((x - width / 2) * depth) / focal
  return {
    x: view.x + side * Math.cos(yaw) + depth * Math.sin(yaw),
    y: eye - ((y - horizon) * depth) / focal,
    z: depth * Math.cos(yaw) - side * Math.sin(yaw) - behind,
  }
}

/** The stands: two frames of fans, so the crowd can bounce. */
export function makeCrowd(width: number, height: number) {
  return [0, 1].map((frame) => {
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d")!
    ctx.fillStyle = "#232a45"
    ctx.fillRect(0, 0, width, height)
    for (let y = 2, row = 0; y < height; y += 5, row++) {
      ctx.fillStyle = row % 6 === 5 ? "#8d97ad" : "#1a2038"
      ctx.fillRect(0, y + 3, width, 2)
      if (row % 6 === 5) continue
      for (let x = (row % 2) * 2; x < width; x += 4) {
        const n = Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1
        if (n < 0.1) continue
        const hop = frame === Math.floor(n * 50) % 2 ? 1 : 0
        ctx.fillStyle = n > 0.5 ? "#c98a62" : "#7a4a2e"
        ctx.fillRect(x, y - 1 - hop, 2, 2)
        ctx.fillStyle = FANS[Math.floor(n * 89) % FANS.length]
        ctx.fillRect(x, y + 1 - hop, 3, 3)
      }
    }
    // Darker toward the top, and dim enough that players stand out in front of it
    for (let y = 0; y < height; y += 4) {
      ctx.fillStyle = `rgba(13,16,32,${(0.62 - 0.34 * (y / height)).toFixed(2)})`
      ctx.fillRect(0, y, width, 4)
    }
    return canvas
  })
}

function drawSky(ctx: Ctx, view: View) {
  const { width, horizon } = view
  const bands = ["#10153a", "#171b48", "#1f2256", "#2b2865", "#3d2e74", "#57357f", "#7a3f85", "#a24c82", "#c8607c", "#e57f74"]
  const tall = horizon / bands.length
  bands.forEach((color, i) => {
    const top = Math.floor(tall * i)
    ctx.fillStyle = color
    ctx.fillRect(0, top, width, Math.ceil(tall) + 1)
    // Two rows of dots blend each band into the one above.
    if (i) for (let x = 0; x < width; x += 2) {
      ctx.fillRect(x, top - 1, 1, 1)
      if (x % 4 === 0) ctx.fillRect(x + 1, top - 2, 1, 1)
    }
  })
  ctx.fillStyle = "#ffffff"
  const slide = Math.round(view.yaw * view.focal)
  for (let i = 0; i < 46; i++) {
    ctx.globalAlpha = i % 3 ? 0.55 : 1
    ctx.fillRect((((i * 73 - slide) % width) + width) % width, (i * 37) % Math.floor(horizon * 0.6), 1, 1)
  }
  ctx.globalAlpha = 1
  drawSkyline(ctx, view)
}

/** A city past the stands, far enough away that only turning your head moves it. */
function drawSkyline(ctx: Ctx, view: View) {
  const { width, horizon, focal, yaw } = view
  const base = Math.round(horizon * 0.98)
  const wide = 13
  const slide = Math.round(yaw * focal * 0.9)
  for (let i = Math.floor((slide - width) / wide); i <= Math.ceil((slide + width) / wide); i++) {
    const n = Math.abs(Math.sin(i * 91.7) * 4375.85) % 1
    const x = Math.round(width / 2 + i * wide - slide)
    if (x > width || x + wide < 0) continue
    const tall = Math.round(Math.min(horizon, 105) * (0.42 + n * 0.32)) // an upright phone has a lot of sky; leave some of it empty
    ctx.fillStyle = n > 0.5 ? "#241f4d" : "#2c2558"
    ctx.fillRect(x, base - tall, wide, tall)
    if (n > 0.8) ctx.fillRect(x + 6, base - tall - 6, 1, 6)
    ctx.fillStyle = "#f3b96b"
    for (let row = 3; row < tall * 0.6; row += 4) {
      for (let col = 2; col < wide - 2; col += 3) if (Math.abs(Math.sin(i * 17 + row * 5.3 + col * 2.1) * 999) % 1 > 0.62) ctx.fillRect(x + col, base - tall + row, 1, 2)
    }
  }
}

/** The stands wrap around the field, so every column of pixels finds how far away the wall is. */
function drawStands(ctx: Ctx, view: View, crowd: HTMLCanvasElement, back: number) {
  const { width, horizon, focal, yaw, eye, behind } = view
  const slide = Math.round(yaw * focal) + crowd.width * 4
  const far = back + STANDS.behind + behind
  const column = (x: number) => {
    const u = (x + 0.5 - width / 2) / focal
    const ahead = Math.cos(yaw) - u * Math.sin(yaw)
    const across = Math.sin(yaw) + u * Math.cos(yaw)
    const wall = across > 0 ? STANDS.side - view.x : STANDS.side + view.x
    const depth = Math.min(ahead > 0 ? far / ahead : Infinity, across ? wall / Math.abs(across) : Infinity)
    const at = (height: number) => Math.round(horizon + ((eye - height) * focal) / depth)
    return { ground: at(0), wall: at(STANDS.wall), top: Math.max(0, at(STANDS.height)) }
  }
  for (let x = 0; x < width; ) {
    const { ground, wall, top } = column(x)
    let end = x + 1
    while (end < width && (slide + end) % crowd.width !== 0) {
      const next = column(end)
      if (next.ground !== ground || next.wall !== wall || next.top !== top) break
      end++
    }
    const rows = Math.min(crowd.height, wall - top)
    ctx.drawImage(crowd, (slide + x) % crowd.width, crowd.height - rows, end - x, rows, x, wall - rows, end - x, rows)
    ctx.fillStyle = "#0d1020"
    ctx.fillRect(x, wall - 1, end - x, ground - wall + 1)
    ctx.fillStyle = "#00a792"
    ctx.fillRect(x, wall, end - x, Math.max(1, ground - wall - 1))
    if (ground - wall > 3) {
      ctx.fillStyle = "#ffd166"
      for (let i = x; i < end; i++) if ((slide + i) % 34 < 16) ctx.fillRect(i, Math.round((wall + ground) / 2) - 1, 1, 1)
    }
    x = end
  }
}

function drawLights(ctx: Ctx, view: View, back: number) {
  for (const x of [-24, 24]) {
    const base = project(view, x, STANDS.height - 1, back + STANDS.behind)
    if (!base.scale) continue
    const at = Math.round(base.x)
    const top = Math.round(base.y)
    // A glow in steps, to keep it pixelated
    for (const size of [34, 25, 17]) {
      ctx.fillStyle = "rgba(255,240,190,0.09)"
      ctx.fillRect(at - size, top - 24 - Math.round(size * 0.6), size * 2 + 1, Math.round(size * 1.2))
      ctx.fillRect(at - size + 4, top - 28 - Math.round(size * 0.6), size * 2 - 7, Math.round(size * 1.2) + 8)
    }
    ctx.fillStyle = "#0d1020"
    ctx.fillRect(at - 1, top - 18, 3, 20)
    ctx.fillRect(at - 11, top - 30, 23, 13)
    ctx.fillStyle = "#fff6c9"
    for (let i = 0; i < 8; i++) ctx.fillRect(at - 9 + (i % 4) * 5, top - 28 + Math.floor(i / 4) * 5, 4, 4)
  }
}

export interface FieldState {
  ballOn: number
  toGo: number
}

// Digits 3 wide and 5 tall, one row after another
const DIGITS = [
  "111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001",
  "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111",
]

/** Colors as the canvas stores them. */
const ink = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255] as const
}
const GRASS = {
  light: ink("#4aa84f"),
  dark: ink("#3b9243"),
  outside: ink("#2b7a39"),
  zoneLight: ink("#c22358"),
  zoneDark: ink("#ad1c4c"),
  line: ink("#f1f7f1"),
  start: ink("#3b82f6"),
  first: ink("#ffd21f"),
}

/** Colors the grass and everything painted on it into data, one pixel at a time. */
export function paintGrass(data: Uint8ClampedArray, view: View, { ballOn, toGo }: FieldState) {
  const { width, height, horizon, focal, behind, eye, yaw } = view
  const rows = height - horizon
  const goal = FIELD.length - ballOn
  const back = goal + FIELD.endZone
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  let at = 0
  // This runs for every pixel, so nothing in here makes a new object or function.
  for (let row = 0; row < rows; row++) {
    const depth = (eye * focal) / (row + 0.5)
    const tall = depth / (row + 0.5) // yards of field this row covers
    const wide = depth / focal // yards for each pixel across
    // A line thinner than a row is blended, so far lines fade out instead of flickering.
    // For each kind of line: how far from its middle it reaches, and how strong it is there.
    const tenReach = Math.max(tall, 0.34) / 2
    const ten = Math.min(1, (0.34 * 1.6) / tall)
    const fiveReach = Math.max(tall, 0.2) / 2
    const fives = Math.min(1, (0.2 * 1.6) / tall) * 0.8
    const dashReach = Math.max(tall, 0.14) / 2
    const dash = Math.min(1, (0.14 * 1.6) / tall) * 0.8
    const markReach = Math.max(tall, 0.45) / 2
    const mark = Math.min(1, Math.min(1, (0.45 * 1.6) / tall) * 1.5)
    const border = FIELD.halfWidth + Math.max(0.6, wide)
    // A tuft is several pixels wide up close, so its shade is kept until the next one.
    let tuftX = NaN
    let tuftZ = NaN
    let shade = 0
    for (let px = 0; px < width; px++, at += 4) {
      const side = (px + 0.5 - width / 2) * wide
      const x = view.x + side * cos + depth * sin
      const z = depth * cos - side * sin - behind
      const yard = ballOn + z
      const edge = Math.abs(x)
      let color = GRASS.outside
      let paint = GRASS.line
      let blend = 0
      if (edge <= FIELD.halfWidth && z <= back) {
        const stripe = Math.floor(yard / 5) & 1
        color = z > goal ? (stripe ? GRASS.zoneLight : GRASS.zoneDark) : stripe ? GRASS.light : GRASS.dark
        if (z <= goal + 0.3) {
          const five = Math.round(yard / 5) * 5
          const off = Math.abs(yard - five)
          if (five % 10 === 0) blend = off > tenReach ? 0 : ten
          else blend = off > fiveReach ? 0 : fives
          // Yard dashes near the middle and the sidelines
          if (tall < 0.9 && blend < dash && (Math.abs(edge - 3.1) < 0.35 || (edge > 24.6 && edge < 25.6)) && Math.abs(yard - Math.round(yard)) <= dashReach) blend = dash
          if (Math.abs(z) <= markReach) {
            blend = mark
            paint = GRASS.start
          }
          if (toGo < goal && Math.abs(z - toGo) <= markReach) {
            blend = mark
            paint = GRASS.first
          }
        }
      } else if (edge < border && z <= back + 0.6) blend = 1
      // Tufts of grass up close, and a floodlit middle that falls off toward the stands
      let light = 1.06 - Math.min(0.2, edge * 0.006)
      if (wide < 0.09) {
        const atX = Math.floor(x * 9)
        const atZ = Math.floor(yard * 5)
        if (atX !== tuftX || atZ !== tuftZ) {
          tuftX = atX
          tuftZ = atZ
          const tuft = Math.sin(atX * 12.9898 + atZ * 78.233) * 43758.5453
          const n = tuft - Math.floor(tuft)
          shade = n > 0.88 ? 0.06 : n < 0.12 ? -0.06 : 0
        }
        light += shade
      }
      data[at] = (color[0] + (paint[0] - color[0]) * blend) * light
      data[at + 1] = (color[1] + (paint[1] - color[1]) * blend) * light
      data[at + 2] = (color[2] + (paint[2] - color[2]) * blend) * light
      data[at + 3] = 255
    }
  }
}

let turf: { image: ImageData; canvas: HTMLCanvasElement; ctx: Ctx; seen: string } | null = null

/** The grass, colored again only when the camera or the ball has moved since the last frame. */
function drawGrass(ctx: Ctx, view: View, state: FieldState) {
  const { width, height, horizon, focal, behind, eye, yaw, x } = view
  const rows = height - horizon
  if (!turf || turf.canvas.width !== width || turf.canvas.height !== rows) {
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = rows
    turf = { image: ctx.createImageData(width, rows), canvas, ctx: canvas.getContext("2d")!, seen: "" }
  }
  // Less than a hundredth of a pixel doesn't count as moving: the camera settles into place more and more slowly.
  const seen = [focal, state.ballOn, state.toGo, x.toFixed(4), behind.toFixed(4), eye.toFixed(4), yaw.toFixed(5)].join()
  if (turf.seen !== seen) {
    turf.seen = seen
    paintGrass(turf.image.data, view, state)
    turf.ctx.putImageData(turf.image, 0, 0)
  }
  ctx.drawImage(turf.canvas, 0, horizon)
}

/** Lets go of the picture of the grass, for when the game closes. */
export function clearGrass() {
  turf = null
}

function drawDigit(ctx: Ctx, digit: number, x: number, y: number, size: number) {
  ;[...DIGITS[digit]].forEach((on, i) => {
    if (on === "1") ctx.fillRect(x + (i % 3) * size, y + Math.floor(i / 3) * size, size, size)
  })
}

export function drawField(ctx: Ctx, view: View, crowd: HTMLCanvasElement, state: FieldState) {
  const back = FIELD.length - state.ballOn + FIELD.endZone
  drawSky(ctx, view)
  drawGrass(ctx, view, state)
  drawLights(ctx, view, back)
  drawStands(ctx, view, crowd, back)

  // Goalposts
  const bar = project(view, 0, 3.3, back)
  if (bar.scale > 0) {
    const size = Math.max(1, Math.round(bar.scale * 0.25))
    const half = Math.round(3.1 * bar.scale)
    const x = Math.round(bar.x)
    const y = Math.round(bar.y)
    ctx.fillStyle = "#ffd21f"
    ctx.fillRect(x - half, y, half * 2 + size, size)
    const top = Math.round(8 * bar.scale)
    ctx.fillRect(x - half, y - top, size, top)
    ctx.fillRect(x + half, y - top, size, top)
    ctx.fillRect(x, y, size, Math.round(3.3 * bar.scale))
  }
}

export function drawPlayer(ctx: Ctx, view: View, image: HTMLCanvasElement, x: number, z: number, lift = 0, tall = PLAYER_HEIGHT, bulk = 1) {
  const feet = project(view, x, lift, z)
  const ground = project(view, x, 0, z)
  if (!feet.scale) return
  const height = Math.max(5, Math.round(feet.scale * tall))
  const width = Math.round((height * image.width * bulk) / image.height)
  // An oval shadow, one row of pixels at a time
  const deep = Math.max(1, Math.round(height * 0.06))
  ctx.fillStyle = "rgba(6,20,10,0.42)"
  for (let row = -deep; row <= deep; row++) {
    const half = Math.round(width * 0.55 * Math.sqrt(1 - (row / (deep + 0.5)) ** 2))
    ctx.fillRect(Math.round(ground.x) - half, Math.round(ground.y) + row, half * 2, 1)
  }
  ctx.drawImage(image, Math.round(feet.x - width / 2), Math.round(feet.y - height), width, height)
}

/** One color for each receiver's route on the play card and number before the snap, unlike any color that means open or covered. */
export const ROUTE_COLORS = ["#5ef0ff", "#ff9f1c", "#d68cff"]

/** A player on the ground after a tackle. */
export function drawTackled(ctx: Ctx, view: View, image: HTMLCanvasElement, x: number, z: number, lift = 0) {
  const at = project(view, x, lift, z)
  if (!at.scale) return
  const height = Math.max(5, Math.round(at.scale * PLAYER_HEIGHT))
  const width = Math.round((height * image.width) / image.height)
  ctx.save()
  ctx.translate(Math.round(at.x), Math.round(at.y - width / 2))
  ctx.rotate(Math.PI / 2)
  ctx.drawImage(image, -Math.round(width / 2), -Math.round(height / 2), width, height)
  ctx.restore()
}

const handUnit = (view: View) => Math.max(2, Math.round(Math.min(view.height, view.width * 1.2) / 75))

/** Where the hands hold the ball. pull is 0 to 1, for how far back the throw is drawn. */
export function handSpot(view: View, pull: number, aim: number) {
  const unit = handUnit(view)
  return { x: view.width / 2 - aim * unit * 6, y: view.height - unit * 11 + pull * unit * 5, size: unit * 7 }
}

/** The point in the world where the hands hold the ball, so a throw can start there. */
export function handsInWorld(view: View, pull: number, aim: number) {
  const { x, y, size } = handSpot(view, pull, aim)
  return unproject(view, x, y, (BALL * view.focal) / size)
}

const BALL = 0.55 // yards across, a little big so it's easy to follow

/** Where the ball is drawn: its real path, starting from the hands and joining it smoothly. */
export function ballInFlight(flight: Flight, t: number, hands: Spot): Spot {
  const at = ballAt(flight, t)
  const start = ballAt(flight, 0)
  const left = (1 - Math.min(1, t / flight.time)) ** 3
  return { x: at.x + (hands.x - start.x) * left, y: at.y + (hands.y - start.y) * left, z: at.z + (hands.z - start.z) * left }
}

/** The ball at a spot on the field, for carrying and bouncing. */
export function drawBall(ctx: Ctx, view: View, x: number, y: number, z: number, spin: number) {
  const at = project(view, x, y, z)
  if (at.scale) ballSprite(ctx, at.x, at.y, at.scale * BALL, spin, project(view, x, 0, z))
}

function ballSprite(ctx: Ctx, x: number, y: number, rawSize: number, spin: number, ground?: { x: number; y: number }) {
  const size = Math.round(Math.hypot(rawSize, 2.5)) // never too small to see, but always shrinking
  if (ground) {
    const wide = Math.max(4, Math.round(size * 1.2))
    ctx.fillStyle = "rgba(6,20,10,0.6)"
    ctx.fillRect(Math.round(ground.x - wide / 2), Math.round(ground.y), wide, Math.max(2, Math.round(size / 4)))
  }
  // A football seen nearly end on: a leaning oval, with the laces turning around it
  const half = size / 2
  const oval = (grow: number, color: string) => {
    ctx.fillStyle = color
    const tall = half + grow
    for (let row = -Math.floor(tall); row <= tall; row++) {
      const wide = Math.round(Math.sqrt(Math.max(0, 1 - (row / (tall + 0.4)) ** 2)) * (half * 0.78 + grow))
      if (wide > 0) ctx.fillRect(Math.round(x) - wide - Math.round(row * 0.25), Math.round(y) + row, wide * 2, 1)
    }
  }
  oval(1, "#0d1020")
  oval(0, "#b5602c")
  if (size > 4) {
    const around = Math.sin(spin * 14)
    ctx.fillStyle = Math.cos(spin * 14) > -0.2 ? "#ffffff" : "#d9824a"
    const thick = Math.max(1, Math.round(size / 9))
    ctx.fillRect(Math.round(x + around * half * 0.45), Math.round(y - half * 0.4), thick, Math.max(2, Math.round(half * 0.8)))
  }
}


/** Where the ball will land, at its true size. Also marks the receiver you're running with. */
export function drawRing(ctx: Ctx, view: View, target: Point, tint = "#ffffff", size = 1.1, solid = false) {
  const at = project(view, target.x, 0, target.z)
  if (!at.scale) return
  const wide = Math.max(4, at.scale * size)
  const tall = Math.max(2, ((view.eye * at.scale) / at.depth) * size)
  const line = solid ? 2 : 1
  const dots = solid ? 160 : 28
  for (const [color, grow] of [["#0d1020", 1], [tint, 0]] as const) {
    ctx.fillStyle = color
    for (let i = 0; i < dots; i++) {
      const angle = (i / dots) * Math.PI * 2
      ctx.fillRect(Math.round(at.x + Math.cos(angle) * wide) - grow, Math.round(at.y + Math.sin(angle) * tall) - grow, line + grow * 2, line + grow * 2)
    }
  }
}

/** Dust kicked up by a hard cut. share is how far along it is, from 0 to 1. */
export function drawDust(ctx: Ctx, view: View, { x, z }: Point, side: number, share: number) {
  const at = project(view, x, 0, z)
  if (!at.scale) return
  for (let i = 0; i < 7; i++) {
    // Away from the cut, each puff a little further and higher
    const away = -side * at.scale * (0.15 + share * (0.3 + i * 0.16))
    const up = at.scale * share * (0.15 + ((i * 3) % 4) * 0.13)
    const size = Math.max(1, Math.round(at.scale * 0.24 * (1 - share * 0.7)))
    ctx.fillStyle = i % 2 ? "#e8dcb8" : "#c9b98a"
    ctx.fillRect(Math.round(at.x + away - size / 2), Math.round(at.y - up - size / 2), size, size)
  }
}

/** A red arrow at the edge of the screen, pointing at someone past it. share is 0 to 1, for how close they are, and near is whether a juke or a spin could beat them. */
export function drawArrow(ctx: Ctx, x: number, y: number, way: "left" | "right" | "down", share: number, near = false) {
  const size = 5 + Math.round(share * 5)
  const row = (at: number, half: number) => {
    const along = way === "left" || way === "down" ? -at : at
    if (way === "down") ctx.fillRect(Math.round(x) - half, Math.round(y) - along - size, half * 2 + 1, 1)
    else ctx.fillRect(Math.round(x) + along, Math.round(y) - half, 1, half * 2 + 1)
  }
  ctx.fillStyle = "#0d1020"
  for (let i = -2; i <= size + 2; i++) row(i, Math.min(size, size - i) + 2)
  ctx.fillStyle = near ? "#ff4d5e" : "#ff9aa3"
  for (let i = 0; i <= size; i++) row(i, size - i)
}

export interface Bubble {
  receiver: number
  x: number
  y: number
}

const BUBBLE = 9 // half its size

/** A spot over the head of each receiver who is on the screen. The others get none. */
export function placeBubbles(view: View, receivers: Point[], top: number): Bubble[] {
  const margin = BUBBLE + 3
  const bubbles = receivers
    .map(({ x, z }, receiver) => ({ receiver, head: project(view, x, PLAYER_HEIGHT, z) }))
    .filter(({ head }) => head.scale > 0 && head.x >= 0 && head.x <= view.width)
    .map(({ receiver, head }) => ({
      receiver,
      x: Math.round(Math.min(view.width - margin, Math.max(margin, head.x))),
      y: Math.max(top + BUBBLE, Math.round(head.y - 22)),
    }))
    .sort((a, b) => a.x - b.x)
  // Keep them from covering each other.
  const room = BUBBLE * 2 + 5
  bubbles.forEach((bubble, i) => {
    if (i) bubble.x = Math.max(bubble.x, bubbles[i - 1].x + room)
  })
  for (let i = bubbles.length - 1, limit = view.width - margin; i >= 0; i--, limit -= room) {
    bubbles[i].x = Math.min(bubbles[i].x, limit)
  }
  return bubbles
}

/** A receiver's number to tap. charge is 0 to 1 while a throw is held. A bullet gets a blue frame. */
export function drawBubble(
  ctx: Ctx,
  view: View,
  { x, y, receiver }: Bubble,
  at: Point,
  { tint = "#f4f4f4", charge, bullet, faded }: { tint?: string; charge: number; bullet: boolean; faded: boolean },
) {
  const half = BUBBLE + (charge > 0 ? 2 : 0)
  ctx.save()
  if (faded) ctx.globalAlpha = 0.35
  // A line down to the helmet
  const head = project(view, at.x, PLAYER_HEIGHT, at.z)
  const drop = head.y - 1 - (y + half)
  ctx.fillStyle = "#ffffff"
  for (let i = 0; i < drop; i += 2) ctx.fillRect(Math.round(x + ((head.x - x) * i) / drop), y + half + i, 1, 1)
  const box = (size: number, fill: string) => {
    ctx.fillStyle = fill
    ctx.fillRect(x - size, y - size + 2, size * 2 + 1, size * 2 - 3)
    ctx.fillRect(x - size + 2, y - size, size * 2 - 3, size * 2 + 1)
  }
  if (bullet) box(half + 2, "#7fe9ff")
  box(half, "#0d1020")
  box(half - 1, tint)
  if (charge > 0 && !bullet) {
    ctx.fillStyle = "#7fe9ff"
    const fill = Math.round((half * 2 - 3) * charge)
    ctx.fillRect(x - half + 2, y + half - 1 - fill, half * 2 - 3, fill)
  }
  ctx.fillStyle = "#0d1020"
  drawDigit(ctx, receiver + 1, x - 3, y - 4, 2)
  ctx.restore()
}

/** The quarterback's own hands. pull is 0 to 1, for how far back the throw is drawn. */
export function drawHands(ctx: Ctx, view: View, pull: number, aim: number, holding: boolean, bob: number, slide = 0) {
  const unit = handUnit(view)
  const spot = handSpot(view, pull, aim)
  const x = Math.round(spot.x + slide)
  const y = Math.round(spot.y + bob)
  const block = (color: string, bx: number, by: number, w: number, h: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x + bx * unit, y + by * unit, w * unit, h * unit)
  }
  if (holding) {
    block("#0d1020", -3, -5, 6, 11)
    block("#0d1020", -4, -3, 8, 7)
    block("#b5602c", -2, -4, 4, 9)
    block("#b5602c", -3, -2, 6, 5)
    block("#8f4720", 2, -2, 1, 5)
    block("#8f4720", -1, 4, 3, 1)
    block("#d9824a", -2, -3, 1, 6)
    block("#eda06a", -2, -2, 1, 2)
    block("#ffffff", 0, -2, 1, 5)
    block("#ffffff", -1, -1, 3, 1)
    block("#ffffff", -1, 1, 3, 1)
  }
  for (const side of [-1, 1]) {
    const at = (left: number, w: number) => (side < 0 ? left : -left - w)
    const drop = holding ? 0 : 3
    block("#0d1020", at(-9, 7), 1 + drop, 7, 14)
    block("#a9683f", at(-8, 5), 2 + drop, 5, 5)
    block("#c98a62", at(-8, 5), 2 + drop, 5, 1)
    // Fingers, then a striped sleeve with a shaded side
    for (const finger of [-7, -5]) block("#8a5130", at(finger, 0.5), 3 + drop, 0.5, 2.5)
    block("#8a5130", at(-4, 1), 3 + drop, 1, 3)
    block("#f4f4f4", at(-8, 5), 6 + drop, 5, 1)
    block("#12657f", at(-8, 5), 7 + drop, 5, 8)
    block("#1d8aa8", at(-8, 1), 7 + drop, 1, 8)
    block("#0c4a5e", at(-4, 1), 7 + drop, 1, 8)
    block("#00c9ae", at(-8, 5), 9 + drop, 5, 1)
  }
}

/** A tackler's arms, reaching around from behind and closing. share is how far closed they are, from 0 to 1. */
export function drawArms(ctx: Ctx, view: View, share: number) {
  const unit = handUnit(view)
  const reach = Math.round(view.width * 0.5 - (view.width * 0.5 - unit * 9) * share) // from the middle to each hand
  const y = Math.round(view.height * 0.66)
  const long = Math.round(view.width * 0.5)
  for (const side of [-1, 1]) {
    const block = (color: string, from: number, down: number, w: number, h: number) => {
      ctx.fillStyle = color
      const left = Math.round(view.width / 2 + side * (reach + from * unit))
      ctx.fillRect(side < 0 ? left - w * unit : left, y + Math.round((down + (side < 0 ? 0 : 2.5)) * unit), w * unit, h * unit)
    }
    const arm = Math.ceil(long / unit)
    block("#0d1020", -1, -1, arm, 8)
    block("#8a1f44", 5, 0, arm, 6)
    block("#e0245e", 5, 0, arm, 2)
    block("#f4f4f4", 4, 0, 1, 6)
    block("#a9683f", 0, 0, 4, 6)
    block("#c98a62", 0, 0, 4, 1)
    for (const finger of [1, 3]) block("#8a5130", 0, finger + 0.5, 2, 0.5)
  }
}
