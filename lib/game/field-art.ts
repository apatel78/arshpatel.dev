import { FIELD } from "./config"
import { QB_DEPTH, viewFor } from "./view"

// First-person drawing without a 3D library: every point is scaled by its
// distance from the camera, and the field is filled one row of pixels at a time.

type Ctx = CanvasRenderingContext2D

const EYE = 5 // camera height in yards, high enough to see over the line
const FANS = ["#00c9ae", "#12657f", "#f4f4f4", "#ffd166", "#e0245e", "#a9683f", "#e8c39e", "#2b3350"]

export interface View {
  width: number
  height: number
  horizon: number
  focal: number
  behind: number // yards from the camera to the line of scrimmage
  spread: number
}

export function makeView(width: number, height: number): View {
  const { fov, back, spread } = viewFor(width / height)
  return {
    width,
    height,
    horizon: Math.round(height * (width < height ? 0.38 : 0.37)),
    focal: height / 2 / Math.tan((fov * Math.PI) / 360),
    behind: QB_DEPTH + back,
    spread,
  }
}

/** Where a point lands on screen. scale is pixels for each yard, or 0 if it's behind the camera. */
export function project(view: View, x: number, y: number, z: number) {
  const depth = z + view.behind
  const scale = depth > 0.8 ? view.focal / depth : 0
  return { x: view.width / 2 + x * scale, y: view.horizon + (EYE - y) * scale, scale }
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
    return canvas
  })
}

function drawSky(ctx: Ctx, view: View, bottom: number) {
  const bands = ["#141a3a", "#1f2352", "#33296b", "#54307b", "#823a80", "#b94c78"]
  bands.forEach((color, i) => {
    ctx.fillStyle = color
    ctx.fillRect(0, Math.floor((bottom * i) / bands.length), view.width, Math.ceil(bottom / bands.length) + 1)
  })
  ctx.fillStyle = "#ffffff"
  for (let i = 0; i < 26; i++) ctx.fillRect((i * 73) % view.width, (i * 37) % Math.max(1, Math.floor(bottom * 0.5)), 1, 1)
}

function drawLights(ctx: Ctx, view: View, base: number) {
  for (const side of [0.14, 0.86]) {
    const x = Math.round(view.width * side)
    ctx.fillStyle = "#0d1020"
    ctx.fillRect(x - 2, base - 34, 4, 34)
    ctx.fillRect(x - 13, base - 48, 26, 16)
    ctx.fillStyle = "#fff6c9"
    for (let i = 0; i < 8; i++) ctx.fillRect(x - 11 + (i % 4) * 6, base - 46 + Math.floor(i / 4) * 7, 4, 5)
  }
}

export interface FieldState {
  ballOn: number
  toGo: number
}

export function drawField(ctx: Ctx, view: View, crowd: HTMLCanvasElement, { ballOn, toGo }: FieldState) {
  const { width, height, horizon, focal, behind } = view
  const goal = FIELD.length - ballOn
  const back = goal + FIELD.endZone
  const wall = Math.round(project(view, 0, 0, back + 6).y)
  const stands = wall - 7

  drawSky(ctx, view, Math.max(1, stands - crowd.height + 8))
  drawLights(ctx, view, stands - crowd.height + 2)
  ctx.drawImage(crowd, 0, stands - crowd.height)
  ctx.fillStyle = "#0d1020"
  ctx.fillRect(0, stands, width, 8)
  ctx.fillStyle = "#00a792"
  ctx.fillRect(0, stands + 1, width, 5)
  ctx.fillStyle = "#ffd166"
  for (let x = 6; x < width; x += 34) ctx.fillRect(x, stands + 3, 16, 1)

  for (let y = wall; y < height; y++) {
    const depth = (EYE * focal) / Math.max(0.5, y - horizon)
    const next = (EYE * focal) / (y + 1 - horizon)
    const z = depth - behind
    const nearer = next - behind // this row covers nearer to z
    const scale = focal / depth
    const covers = (line: number) => line <= z && line > nearer

    // Outside the sidelines
    ctx.fillStyle = "#2b7a39"
    ctx.fillRect(0, y, width, 1)
    const left = Math.round(width / 2 - FIELD.halfWidth * scale)
    const across = Math.round(FIELD.halfWidth * 2 * scale)
    if (z <= back) {
      const stripe = Math.floor((ballOn + z) / 5)
      ctx.fillStyle = z > goal ? (stripe % 2 ? "#c22358" : "#ad1c4c") : stripe % 2 ? "#4aa84f" : "#3d9745"
      ctx.fillRect(left, y, across, 1)
      const edge = Math.max(1, Math.round(0.5 * scale))
      ctx.fillStyle = "#f1f7f1"
      ctx.fillRect(left - edge, y, edge, 1)
      ctx.fillRect(left + across, y, edge, 1)
    }

    // Yard lines. Close ones are several rows thick.
    const thick = 0.12
    const nearLine = Math.round((ballOn + (z + nearer) / 2) / 5) * 5 - ballOn
    const onLine = covers(nearLine) || Math.abs((z + nearer) / 2 - nearLine) < thick
    // Far away, several lines share a row, so leave them out.
    if (onLine && z - nearer < 2.5 && nearLine <= goal && nearLine > -behind) {
      ctx.fillStyle = "#f1f7f1"
      ctx.fillRect(left, y, across, 1)
    } else if (z < goal && scale > 6) {
      const yard = Math.round((z + nearer) / 2)
      if (covers(yard) || Math.abs((z + nearer) / 2 - yard) < 0.07) {
        ctx.fillStyle = "#d5ecd6"
        for (const x of [-3.1, 3.1]) ctx.fillRect(Math.round(width / 2 + x * scale - scale * 0.3), y, Math.max(1, Math.round(scale * 0.6)), 1)
      }
    }
    const mark = (line: number, color: string) => {
      if (!covers(line) && Math.abs((z + nearer) / 2 - line) >= 0.16) return
      ctx.fillStyle = color
      ctx.fillRect(left, y, across, 1)
    }
    mark(0, "#3b82f6")
    if (toGo < goal) mark(toGo, "#ffd21f")
  }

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

export function drawPlayer(ctx: Ctx, view: View, image: HTMLCanvasElement, x: number, z: number, lift = 0) {
  const feet = project(view, x, lift, z)
  const ground = project(view, x, 0, z)
  if (!feet.scale) return
  const height = Math.max(8, Math.round(feet.scale * 2.7))
  const width = Math.round((height * image.width) / image.height)
  ctx.fillStyle = "rgba(6,20,10,0.4)"
  ctx.fillRect(Math.round(ground.x - width * 0.45), Math.round(ground.y - height * 0.04), Math.round(width * 0.9), Math.max(1, Math.round(height * 0.08)))
  ctx.drawImage(image, Math.round(feet.x - width / 2), Math.round(feet.y - height), width, height)
}

/** A player on the ground after a tackle. */
export function drawTackled(ctx: Ctx, view: View, image: HTMLCanvasElement, x: number, z: number) {
  const at = project(view, x, 0, z)
  if (!at.scale) return
  const height = Math.max(8, Math.round(at.scale * 2.7))
  const width = Math.round((height * image.width) / image.height)
  ctx.save()
  ctx.translate(Math.round(at.x), Math.round(at.y - width / 2))
  ctx.rotate(Math.PI / 2)
  ctx.drawImage(image, -Math.round(width / 2), -Math.round(height / 2), width, height)
  ctx.restore()
}

export function drawBall(ctx: Ctx, view: View, x: number, y: number, z: number, spin: number) {
  const at = project(view, x, y, z)
  if (!at.scale) return
  const ground = project(view, x, 0, z)
  const size = Math.max(3, Math.round(at.scale * 0.55))
  ctx.fillStyle = "rgba(6,20,10,0.45)"
  ctx.fillRect(Math.round(ground.x - size / 2), Math.round(ground.y), size, Math.max(1, Math.round(size / 4)))
  const px = Math.round(at.x - size / 2)
  const py = Math.round(at.y - size / 2)
  ctx.fillStyle = "#0d1020"
  ctx.fillRect(px - 1, py, size + 2, size)
  ctx.fillRect(px, py - 1, size, size + 2)
  ctx.fillStyle = "#b5602c"
  ctx.fillRect(px, py, size, size)
  ctx.fillStyle = "#ffffff"
  if (size > 3) ctx.fillRect(px + (Math.floor(spin * 14) % 3) * Math.floor(size / 3), py + 1, Math.max(1, Math.floor(size / 5)), size - 2)
}

/** The quarterback's own hands. pull is 0 to 1, for how far back the throw is drawn. */
export function drawHands(ctx: Ctx, view: View, pull: number, aim: number, holding: boolean, bob: number) {
  const unit = Math.max(2, Math.round(Math.min(view.height, view.width * 1.2) / 75))
  const x = Math.round(view.width / 2 - aim * unit * 6)
  const y = Math.round(view.height - unit * 11 + pull * unit * 5 + bob)
  const block = (color: string, bx: number, by: number, w: number, h: number) => {
    ctx.fillStyle = color
    ctx.fillRect(x + bx * unit, y + by * unit, w * unit, h * unit)
  }
  if (holding) {
    block("#0d1020", -3, -5, 6, 11)
    block("#0d1020", -4, -3, 8, 7)
    block("#b5602c", -2, -4, 4, 9)
    block("#b5602c", -3, -2, 6, 5)
    block("#d9824a", -2, -3, 1, 6)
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
    block("#f4f4f4", at(-8, 5), 6 + drop, 5, 1)
    block("#12657f", at(-8, 5), 7 + drop, 5, 8)
  }
}
