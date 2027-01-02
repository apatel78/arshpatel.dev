"use client"

import { useEffect, useRef, useState } from "react"
import { usePixelCanvas } from "./use-pixel-canvas"
import { pixelFont } from "@/lib/fonts"
import { type Facing, makeSheet, runFrame, type Sheet, SPRITE, TEAMS } from "@/lib/game/sprites"
import {
  COACH,
  doorOf,
  findPath,
  move,
  type Place,
  placeAt,
  placeNear,
  PLACES,
  START,
  type Tile,
  TOWN,
  trees,
} from "@/lib/game/town"
import { drawAir, drawTown, drawTree, drawWater, label, TILE } from "@/lib/game/town-art"

const KEYS: Record<string, [number, number]> = {
  arrowup: [0, -1], w: [0, -1],
  arrowdown: [0, 1], s: [0, 1],
  arrowleft: [-1, 0], a: [-1, 0],
  arrowright: [1, 0], d: [1, 0],
}

/** Words over a door. half is half as wide as the sign behind them. */
const FLAGS: Partial<Record<Place["id"], { text: string; half: number; color: string }>> = {
  stadium: { text: "PLAY", half: 22, color: "#e0245e" },
  house: { text: "MEET ME", half: 33, color: "#12657f" },
}

const font = pixelFont.style.fontFamily

interface Art {
  town: HTMLCanvasElement
  tree: HTMLCanvasElement
  player: Sheet
  coach: Sheet
}

interface TownProps {
  start?: Tile
  paused: boolean
  onOpen: (place: Place, player: Tile) => void
}

export default function Town({ start = START, paused, onOpen }: TownProps) {
  const art = useRef<Art | null>(null)
  const player = useRef({ at: start, facing: "down" as Facing, moving: false })
  const held = useRef(new Set<string>())
  const walk = useRef<{ path: Tile[]; open: Place | null } | null>(null)
  const camera = useRef({ x: 0, y: 0 })
  const time = useRef(0)
  const calm = useRef(false) // keeps the scenery still for anyone who asked for less motion
  const [near, setNear] = useState<Place | null>(null)
  const [walked, setWalked] = useState(false)

  useEffect(() => {
    let stale = false
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    // The signs are drawn with the pixel font, so wait for it.
    document.fonts
      .load(`8px ${font}`)
      .catch(() => null)
      .then(() => {
        if (!stale)
          art.current = { town: drawTown(font), tree: drawTree(), player: makeSheet(TEAMS.comets), coach: makeSheet(TEAMS.coach) }
      })
    return () => {
      stale = true
    }
  }, [])

  const open = (place: Place) => {
    held.current.clear()
    walk.current = null
    onOpen(place, player.current.at)
  }

  useEffect(() => {
    const keys = held.current
    if (paused) {
      keys.clear()
      return
    }
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (KEYS[key]) {
        event.preventDefault()
        keys.add(key)
        walk.current = null
      } else if ((key === "e" || key === "enter" || key === " ") && !(event.target as HTMLElement).closest("a, button")) {
        const place = placeNear(player.current.at)
        if (place) {
          event.preventDefault()
          open(place)
        }
      }
    }
    const up = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase())
    const clear = () => keys.clear()
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", clear)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", clear)
    }
  })

  const step = (seconds: number) => {
    const me = player.current
    let dx = 0
    let dy = 0
    for (const key of held.current) {
      dx += KEYS[key][0]
      dy += KEYS[key][1]
    }
    const route = walk.current
    if (route) {
      const next = route.path[0]
      if (!next) {
        walk.current = null
        if (route.open) open(route.open)
      } else {
        const gap = { x: next.x - me.at.x, y: next.y - me.at.y }
        if (Math.hypot(gap.x, gap.y) < 0.12) route.path.shift()
        // Slow down for the last bit so a frame never steps past the target.
        const pull = 1 / (6 * Math.max(seconds, 0.001))
        dx = gap.x * pull
        dy = gap.y * pull
      }
    }
    const at = move(me.at, dx, dy, seconds)
    me.moving = Math.hypot(at.x - me.at.x, at.y - me.at.y) > 0.001
    if (dx || dy) me.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up"
    me.at = at
    if (me.moving && !walked) setWalked(true)

    const place = placeNear(at)
    if (place?.id !== near?.id) setNear(place)
  }

  const { canvas, screen } = usePixelCanvas(200, (ctx, { width, height }, seconds) => {
    const images = art.current
    ctx.fillStyle = "#1d5a2c"
    ctx.fillRect(0, 0, width, height)
    if (!images) return
    time.current += seconds
    if (!paused) step(seconds)

    // Follow the player, stopping at the edge of town.
    const me = player.current
    const follow = (at: number, view: number, world: number) =>
      view >= world ? Math.round((world - view) / 2) : Math.round(Math.min(world - view, Math.max(0, at - view / 2)))
    const cam = {
      x: follow(me.at.x * TILE, width, TOWN.width * TILE),
      y: follow(me.at.y * TILE, height, TOWN.height * TILE),
    }
    camera.current = cam
    ctx.drawImage(images.town, -cam.x, -cam.y)
    const breeze = calm.current ? 0 : time.current
    drawWater(ctx, cam, breeze)

    const person = (sheet: Sheet, at: Tile, facing: Facing, frame: number) => {
      const x = Math.round(at.x * TILE - SPRITE.width / 2) - cam.x
      const y = Math.round(at.y * TILE - SPRITE.height + 5) - cam.y
      ctx.fillStyle = "rgba(8,20,12,0.35)"
      ctx.fillRect(x + 1, y + SPRITE.height - 2, SPRITE.width - 2, 3)
      ctx.drawImage(sheet[facing][frame], x, y)
    }
    const things = trees.map((tree) => ({
      y: tree.y + 0.9,
      draw: () => ctx.drawImage(images.tree, tree.x * TILE - 2 - cam.x, tree.y * TILE - 9 - cam.y),
    }))
    things.push({ y: COACH.y, draw: () => person(images.coach, COACH, "down", 0) })
    things.push({
      y: me.at.y,
      draw: () => person(images.player, me.at, me.facing, me.moving ? runFrame(time.current) : 0),
    })
    things.sort((a, b) => a.y - b.y).forEach((thing) => thing.draw())
    drawAir(ctx, cam, breeze)

    // A bouncing arrow over every door, with words on the two that matter most.
    const bounce = Math.floor(time.current * 3) % 2
    for (const place of PLACES) {
      const door = doorOf(place)
      const x = Math.round(door.x * TILE) - cam.x
      const y = place.y * TILE + place.height * TILE - 34 + bounce - cam.y
      const flag = FLAGS[place.id]
      if (flag) {
        const top = y - (place.id === "stadium" ? 33 : 13)
        ctx.fillStyle = "#0d1020"
        ctx.fillRect(x - flag.half - 1, top - 5, flag.half * 2 + 2, 18)
        ctx.fillStyle = flag.color
        ctx.fillRect(x - flag.half, top - 4, flag.half * 2, 16)
        label(ctx, font, flag.text, x, top, "#ffffff")
        for (let i = 0; i < 6; i++) ctx.fillRect(x - 6 + i, top + 13 + i, 12 - i * 2, 1)
      } else {
        for (let i = 0; i < 8; i++) {
          ctx.fillStyle = "#0d1020"
          ctx.fillRect(x - 7 + i, y + i - 1, 14 - i * 2, 3)
        }
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = "#ffd166"
          ctx.fillRect(x - 5 + i, y + i, 10 - i * 2, 1)
        }
      }
    }

    // Coach points new visitors to the stadium.
    const bubble = { x: Math.round(COACH.x * TILE) - cam.x - 28, y: Math.round(COACH.y * TILE) - cam.y - 42 }
    ctx.fillStyle = "#0d1020"
    ctx.fillRect(bubble.x - 1, bubble.y - 1, 82, 26)
    ctx.fillStyle = "#ffffff"
    ctx.fillRect(bubble.x, bubble.y, 80, 24)
    ctx.fillRect(bubble.x + 26, bubble.y + 24, 4, 3)
    label(ctx, font, "GAME'S", bubble.x + 40, bubble.y + 3, "#0d1020", "#ffffff")
    label(ctx, font, "THIS WAY!", bubble.x + 40, bubble.y + 13, "#0d1020", "#ffffff")
  })

  // Tap the ground to walk there, or a building to walk to its door and go in.
  const tap = (event: React.PointerEvent) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    const { scale } = screen.current
    const x = ((event.clientX - bounds.left) / scale + camera.current.x) / TILE
    const y = ((event.clientY - bounds.top) / scale + camera.current.y) / TILE
    const place = placeAt(Math.floor(x), Math.floor(y)) ?? null
    const path = findPath(player.current.at, place ? doorOf(place) : { x, y })
    if (path) walk.current = { path, open: place }
  }

  return (
    <div className="absolute inset-0 touch-none select-none overflow-hidden" onPointerDown={tap}>
      <canvas
        ref={canvas}
        role="img"
        aria-label="A pixel town with a stadium and a building for each project. Use Find my work to open any of them from a list."
        className="[image-rendering:pixelated]"
      />
      <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4 text-center">
        {near && !paused ? (
          <button
            type="button"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => open(near)}
            className="pixel-button pointer-events-auto text-sm sm:text-base"
          >
            {near.action}
          </button>
        ) : walked ? null : (
          <p className="pixel-box text-[10px] leading-relaxed sm:text-xs">
            <span className="pointer-coarse:hidden">Arrow keys or click to walk</span>
            <span className="hidden pointer-coarse:inline">Tap to walk. Tap a building to go in.</span>
          </p>
        )}
      </div>
    </div>
  )
}
