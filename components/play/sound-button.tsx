"use client"

import { useEffect, useState } from "react"
import { setSound } from "@/lib/game/sound"

const KEY = "fourth-and-arsh-sound"

/** Turns the sound on and off, here or with the M key. The choice is remembered. */
export default function SoundButton({ className }: { className: string }) {
  const [on, setOn] = useState(true)

  useEffect(() => {
    let saved = true
    try {
      saved = localStorage.getItem(KEY) !== "off"
    } catch {
      // Storage can be blocked. It starts on.
    }
    setOn(saved)
    setSound(saved)
  }, [])

  const change = () => {
    setOn(!on)
    setSound(!on, true)
    try {
      localStorage.setItem(KEY, on ? "off" : "on")
    } catch {
      // Not saved, which is fine.
    }
  }

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "m" || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      if ((event.target as HTMLElement).closest("input, textarea")) return
      change()
    }
    window.addEventListener("keydown", down)
    return () => window.removeEventListener("keydown", down)
  })

  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label="Sound"
      title={on ? "Sound is on (M)" : "Sound is off (M)"}
      onClick={(event) => {
        change()
        // After a tap or a click, the keyboard goes back to the game.
        if (event.detail > 0) event.currentTarget.blur()
      }}
      className={`border-4 border-[#0d1020] bg-[#0b2b38] px-2 py-1.5 text-white hover:bg-[#12657f] ${className}`}
    >
      <svg viewBox="0 0 12 10" className="h-5 w-6" shapeRendering="crispEdges" aria-hidden="true">
        <path d="M0 3h2v4H0zM2 2h1v6H2zM3 1h1v8H3zM4 0h1v10H4z" fill="currentColor" />
        {on ? (
          <path d="M6 3h1v4H6zM8 2h1v6H8zM10 1h1v8h-1z" fill="#7fe9da" />
        ) : (
          <path d="M6 2h1v1H6zM7 3h1v1H7zM8 4h1v2H8zM9 3h1v1H9zM10 2h1v1h-1zM7 6h1v1H7zM6 7h1v1H6zM9 6h1v1H9zM10 7h1v1h-1z" fill="#ff7d8a" />
        )}
      </svg>
    </button>
  )
}
