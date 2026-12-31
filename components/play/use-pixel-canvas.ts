import { useEffect, useRef } from "react"

export interface Screen {
  width: number // in game pixels
  height: number
  scale: number // screen pixels for each game pixel
}

const FRAME = 9.5 // milliseconds, at least, between two frames, so a 120 Hz screen gets 60 a second and uses half the power

export type Draw = (ctx: CanvasRenderingContext2D, screen: Screen, seconds: number) => void

/**
 * Runs a game loop on a low-resolution canvas that is scaled up in whole
 * steps, which keeps the pixels square. shortSide is roughly how many game
 * pixels fit across the shorter side. The browser pauses it in hidden tabs.
 */
export function usePixelCanvas(shortSide: number, draw: Draw) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const screen = useRef<Screen>({ width: 1, height: 1, scale: 1 })
  const latest = useRef(draw)
  useEffect(() => {
    latest.current = draw
  })

  useEffect(() => {
    const element = canvas.current
    const ctx = element?.getContext("2d")
    if (!element || !ctx) return
    const box = element.parentElement!

    const resize = () => {
      const { clientWidth, clientHeight } = box
      const scale = Math.max(2, Math.round(Math.min(clientWidth, clientHeight) / shortSide))
      const width = Math.ceil(clientWidth / scale)
      const height = Math.ceil(clientHeight / scale)
      if (width === element.width && height === element.height && scale === screen.current.scale) return
      screen.current = { width, height, scale }
      element.width = width
      element.height = height
      element.style.width = `${width * scale}px`
      element.style.height = `${height * scale}px`
      ctx.imageSmoothingEnabled = false
    }
    resize()
    // Setting the size clears the canvas, so draw again right away.
    const observer = new ResizeObserver(() => {
      resize()
      latest.current(ctx, screen.current, 0)
    })
    observer.observe(box)

    let last = performance.now()
    let frame = requestAnimationFrame(function loop(now) {
      frame = requestAnimationFrame(loop)
      if (now - last < FRAME && now >= last) return
      // The first frame can be stamped slightly before the loop began, so never go backward.
      latest.current(ctx, screen.current, Math.min(Math.max(now - last, 0) / 1000, 0.05))
      last = now
    })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [shortSide])

  return { canvas, screen }
}
