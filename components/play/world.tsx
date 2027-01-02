"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import Football from "./football"
import { HousePanel, Panel, ProjectPanel, WorkshopPanel } from "./place-panel"
import SoundButton from "./sound-button"
import Town from "./town"
import ContactMeModal from "@/components/contact-me-modal"
import { pixelFont } from "@/lib/fonts"
import { play, startSound } from "@/lib/game/sound"
import { doorOf, type Place, PLACES, START, type Tile } from "@/lib/game/town"

type Open = Place["id"] | "menu" | null

const cornerButton = "border-4 border-[#0d1020] bg-[#0b2b38] px-3 py-2 text-[10px] text-white hover:bg-[#12657f] sm:text-xs"

export default function World() {
  const [playing, setPlaying] = useState(false)
  const [open, setOpen] = useState<Open>(null)
  const from = useRef<Tile>(START) // where to put the player when they come back

  useEffect(startSound, [])

  const visit = (place: Place, player: Tile) => {
    from.current = player
    play("door")
    if (place.id === "stadium") {
      setOpen(null)
      setPlaying(true)
    } else {
      setOpen(place.id)
    }
  }
  const close = () => setOpen(null)

  return (
    <div className={`${pixelFont.className} relative h-[calc(100dvh-4rem)] min-h-[18rem] overflow-hidden overscroll-none bg-[#1d5a2c] text-white`}>
      {playing ? (
        <>
          <Football
            onExit={() => {
              play("door")
              setPlaying(false)
            }}
            onMeet={() => {
              play("door")
              setPlaying(false)
              setOpen("house")
            }}
          />
        </>
      ) : (
        <>
          <Town start={from.current} paused={open !== null} onOpen={visit} />
          <div className="absolute inset-x-3 top-3 flex justify-between">
            <Link href="/" className={cornerButton}>
              Exit
            </Link>
            <div className="flex gap-2">
              <SoundButton className="" />
              <button type="button" onClick={() => setOpen("menu")} className={cornerButton}>
                Find my work
              </button>
            </div>
          </div>
        </>
      )}

      {open === "menu" && (
        <Panel title="Where to?" onClose={close}>
          <ul className="space-y-3">
            {PLACES.map((place) => (
              <li key={place.id}>
                <button
                  type="button"
                  onClick={() => visit(place, doorOf(place))}
                  className="w-full border-4 border-[#0d1020] bg-background p-3 text-left font-medium hover:bg-[#ffd166] hover:text-[#0d1020] focus-visible:bg-[#ffd166] focus-visible:text-[#0d1020]"
                >
                  {place.name}
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      {(open === "lumaurel" || open === "flexspotff" || open === "zf") && <ProjectPanel slug={open} onClose={close} />}
      {open === "workshop" && <WorkshopPanel onClose={close} />}
      {open === "house" && <HousePanel onClose={close} />}
      {open === "mail" && <ContactMeModal onClose={close} />}
    </div>
  )
}
