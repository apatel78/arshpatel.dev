"use client"

import { useEffect, useRef, useState } from "react"
import { type Art, type Camera, drawScene, makeArt, makeScene, moveCamera, paceOf, type Scene } from "./field-scene"
import { DOWN, EnterScore, type Entry, startTicket, TopScores, useBoards } from "./leaderboard"
import { guard, isAllowed, isBarred } from "./people"
import CallArt from "./play-art"
import PlayPicker from "./play-picker"
import SoundButton from "./sound-button"
import { useFieldInput } from "./use-field-input"
import { usePixelCanvas } from "./use-pixel-canvas"
import { pixelStyle, profile } from "@/lib/content"
import { DRIVE, type Mode } from "@/lib/game/config"
import { downName, yardLine } from "@/lib/game/downs"
import type { Run } from "@/lib/game/drive"
import { clearGrass, handsInWorld } from "@/lib/game/field-art"
import { makesTop } from "@/lib/game/leaderboard"
import { callName } from "@/lib/game/play-menu"
import { type Events, type Game, type Hands, missed, quickPlay } from "@/lib/game/quick-play"
import { clearStands, crowdLevel, play as sound, roar, setCrowd } from "@/lib/game/sound"

// Quick Play: the screens and scoreboard around the field. What happens in the game is up to quick-play.ts.

const END_PAUSE = 600 // milliseconds before the final screen's buttons work, so a tap to skip can't hit them
const SURE = 2500 // milliseconds to press Quit again in the middle of a game

const MODE_KEY = "fourth-and-arsh-mode"
const bestKey = (mode: Mode) => `fourth-and-arsh-best5-${mode}` // a new name when old scores can't be compared
const TIPS = [", then throw to an open receiver", ". Nobody open? Scramble and run for it", ". Hold a number for a bullet"] // on the first few passes, after "Space to snap"

/** How to snap the ball, by keyboard or by touch. */
const ToSnap = () => (
  <>
    <span className="pointer-coarse:hidden">Space</span>
    <span className="hidden pointer-coarse:inline">Tap</span> to snap
  </>
)

/** What to press, and what it does. */
const KEYS: [string[], string][] = [
  [["1", "2", "3"], "Pick a play, throw"],
  [["Space"], "Snap the ball"],
  [["C"], "Run with the QB"],
  [["WASD", "Arrows"], "Look and run"],
  [["Q", "E"], "Juke, spin up close"],
  [["F", "R"], "Flip, change play"],
  [["M"], "Sound on or off"],
]
const TOUCHES: [string[], string][] = [
  [["Tap"], "Pick, snap, throw"],
  [["Hold"], "Throw a bullet"],
  [["Drag"], "Look and run"],
  [["Buttons"], "Scramble, or juke and spin up close"],
]

function Controls({ rows, className }: { rows: [string[], string][]; className: string }) {
  return (
    <dl className={`grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2.5 border-t-4 ${rows === KEYS ? "sm:grid-cols-[auto_1fr_auto_1fr]" : ""} [@media(max-height:480px)]:gap-x-2 [@media(max-height:480px)]:text-[10px] border-[#0d1020] pt-4 text-left text-[10px] sm:text-xs [@media(max-height:480px)]:gap-y-1 [@media(max-height:480px)]:pt-2 ${className}`}>
      {rows.map(([keys, does]) => (
        <div key={does} className="contents">
          <dt className="flex gap-1.5">
            {keys.map((key) => (
              <kbd key={key} className="border-2 border-[#7fe9da] bg-[#0d1020] px-2 py-1 font-[inherit] text-[#ffd21f]">
                {key}
              </kbd>
            ))}
          </dt>
          <dd>{does}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function Football({ onExit, onMeet }: { onExit: () => void; onMeet: () => void }) {
  const art = useRef<Art | null>(null)
  const scene = useRef<Scene | null>(null)
  const camera = useRef<Camera>({ back: 0, facing: 0, chase: null })
  const hands = useRef<Hands | null>(null)
  const events = useRef<Pick<Events, "changed" | "over"> | null>(null)
  const started = useRef<Game | null>(null)
  // One game for as long as this is on the screen. It reaches whatever the last render set up through the refs.
  const game = (started.current ??= quickPlay(
    {
      steering: () => hands.current!.steering(),
      hold: () => hands.current!.hold(),
      drop: () => hands.current!.drop(),
      resting: () => hands.current!.resting(),
      letGo: (steering) => hands.current!.letGo(steering),
      takeOver: () => hands.current!.takeOver(),
      forgetKeys: () => hands.current!.forgetKeys(),
      useKeys: () => hands.current!.useKeys(),
      reset: () => hands.current!.reset(),
    },
    {
      spread: () => scene.current?.view.spread ?? null,
      pace: (play) => paceOf(play, camera.current),
      ahead: () => void (camera.current.facing = 0),
      ball: () => handsInWorld(scene.current!.view, 1, 0),
    },
    { changed: () => events.current!.changed(), over: (run) => events.current!.over(run), sound, roar },
  ))
  const ticket = useRef<ReturnType<typeof startTicket> | null>(null)
  const endedAt = useRef(0)
  const calm = useRef(false) // no spinning view for anyone who asked for less motion
  const hudBox = useRef<HTMLDListElement>(null)
  const startButton = useRef<HTMLButtonElement>(null)

  const [hud, setHud] = useState(game.hud)
  const [best, setBest] = useState({ easy: 0, hard: 0 })
  const [mode, setMode] = useState<Mode>("easy")
  const [record, setRecord] = useState(false)
  const [barred, setBarred] = useState(false) // a bot, which can't play
  const [entry, setEntry] = useState<Entry | "unsaved" | null>(null) // the run that just ended
  const [listing, setListing] = useState(false) // the top scores, on the start screen
  const [leaving, setLeaving] = useState(false) // Quit was pressed once in the middle of a game
  const { boards, setBoards, load } = useBoards()

  const hudBottom = () => (hudBox.current ? hudBox.current.offsetTop + hudBox.current.offsetHeight + 4 : 0)

  useEffect(() => {
    calm.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    art.current = makeArt()
    guard().catch(() => {}) // without it, the server decides by itself
    try {
      const saved = (key: Mode) => Number(localStorage.getItem(bestKey(key))) || 0
      setBest({ easy: saved("easy"), hard: saved("hard") })
      if (localStorage.getItem(MODE_KEY) === "hard") setMode("hard")
    } catch {
      // Storage can be blocked. The game works without a saved best score.
    }
  }, [])

  // The crowd and the field stay in the stadium.
  useEffect(
    () => () => {
      clearStands()
      clearGrass()
    },
    [],
  )

  // Keep keyboard players on the main button of each screen.
  useEffect(() => {
    if (hud.phase === "title" || hud.phase === "over") startButton.current?.focus()
  }, [hud.phase])

  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(() => setLeaving(false), SURE)
    return () => clearTimeout(timer)
  }, [leaving])

  const chooseMode = (choice: Mode) => {
    setMode(choice)
    try {
      localStorage.setItem(MODE_KEY, choice)
    } catch {
      // Not saved, which is fine.
    }
  }

  /** False just after the last play, when a tap was probably meant to skip the result. */
  const settled = () => performance.now() - endedAt.current > END_PAUSE

  const kickOff = () => {
    if (!settled()) return
    if (isBarred()) return setBarred(true)
    setRecord(false)
    setEntry(null)
    setListing(false)
    // The game doesn't wait for the ticket, and carries on without one if the server is down.
    const asked = (ticket.current = startTicket(mode))
    asked.then((answer) => {
      if (answer !== "bot" || ticket.current !== asked) return
      game.stop()
      setBarred(true)
    })
    game.kickOff(mode, Math.floor(Math.random() * 1e6))
  }

  /** The clock ran out. */
  const over = ({ score }: Run) => {
    const { mode: played, plays } = game.now
    endedAt.current = performance.now()
    load()
    const asked = ticket.current
    asked?.then((answer) => {
      if (ticket.current === asked) setEntry(answer && answer !== "bot" ? { ticket: answer.ticket, plays } : "unsaved")
    })
    if (score <= best[played]) return
    setBest({ ...best, [played]: score })
    setRecord(true)
    try {
      localStorage.setItem(bestKey(played), String(score))
    } catch {
      // Not saved, which is fine.
    }
  }

  const input = useFieldInput({
    now: () => ({ phase: game.now.phase, play: game.now.play, scale: screen.current.scale }),
    snap: game.snap,
    skip: game.skip,
    throwBall: game.throwTo,
    unseen: game.unseen,
    scramble: game.scramble,
    change: game.change,
    pick: game.pick,
    flip: game.flip,
    aim: (step) => game.aim((game.now.aimed + step + 3) % 3),
    dodge: game.dodge,
    look: (pixels) => {
      if (scene.current) camera.current.facing += (pixels / (scene.current.view.focal * screen.current.scale)) * 1.4
    },
    exit: () => quit(),
  })
  hands.current = {
    steering: input.steering,
    hold: () => input.hold.current,
    drop: () => void (input.hold.current = null),
    resting: input.resting,
    letGo: input.letGo,
    takeOver: input.takeOver,
    forgetKeys: input.forgetKeys,
    useKeys: input.useKeys,
    reset: input.reset,
  }
  events.current = { changed: () => setHud(game.hud()), over }

  const { canvas, screen } = usePixelCanvas(210, (ctx, { width, height }, seconds) => {
    if (!art.current) return
    if (!scene.current || scene.current.view.width !== width || scene.current.view.height !== height) {
      if (scene.current) setHud(game.hud()) // the scoreboard changed size, and the text under it has to move
      scene.current = makeScene(width, height)
    }
    const { view } = scene.current
    const play = game.frame(seconds)
    const { phase, run, clock, ball, refused } = game.now
    setCrowd(crowdLevel(run, run.secondsLeft, phase !== "title" && phase !== "over"))
    moveCamera(view, camera.current, { phase, play, clock, push: input.turning(width), seconds, calm: calm.current })
    const top = Math.ceil(hudBottom() / screen.current.scale)
    const bubbles = drawScene(ctx, scene.current, art.current, { phase, play, downs: run, clock, hands: ball, hold: input.hold.current, top, calm: calm.current, refused })
    input.showNumbers(bubbles, clock)
    game.getAhead()
  })

  const quit = () => {
    // One stray thumb or key shouldn't end the game.
    if (phase === "title" || phase === "over" || leaving) return onExit()
    setLeaving(true)
  }

  const { phase, run } = hud
  const { clock, penalty } = hud
  const running = hud.call?.kind === "run"
  const onBoard = phase === "over" && boards !== null && boards !== "down" && !Object.values(boards).flat().some(({ mine }) => mine) && makesTop(boards[hud.played], run.score)

  return (
    <div
      className="absolute inset-0 touch-none select-none overflow-hidden"
      onContextMenu={(event) => event.preventDefault()}
      {...input.handlers}
    >
      <canvas ref={canvas} role="img" aria-label="Football field from the quarterback's view" className="[image-rendering:pixelated]" />

      {phase !== "title" && (
        <dl
          ref={hudBox}
          className="pixel-box pointer-events-none absolute left-1/2 top-3 grid w-[min(94%,34rem)] -translate-x-1/2 grid-cols-[1.1fr_1fr_1.4fr_0.7fr] gap-y-2 text-center text-[10px] sm:text-xs big:w-[52rem] big:text-lg"
        >
          <div>
            <dt className="text-[#7fe9da]">SCORE</dt>
            <dd className={`mt-1 text-sm sm:text-lg big:text-3xl ${hud.fined ? "text-[#ff7d8a]" : ""}`}>{run.score}</dd>
          </div>
          <div>
            <dt className={penalty ? "text-[#ff7d8a]" : "text-[#7fe9da]"}>{penalty ? `-${penalty} SEC` : "TIME"}</dt>
            <dd className={`mt-1 text-sm sm:text-lg big:text-3xl ${clock <= 10 || penalty ? "text-[#ff7d8a]" : ""}`}>
              {Math.floor(clock / 60)}:{String(clock % 60).padStart(2, "0")}
            </dd>
          </div>
          <div>
            <dt className="text-[#7fe9da]">BALL ON</dt>
            <dd className="mt-1 whitespace-nowrap text-sm sm:text-lg big:text-3xl">{yardLine(hud.ballOn)}</dd>
          </div>
          <div>
            <dt className="text-[#7fe9da]">TDS</dt>
            <dd className="mt-1 text-sm sm:text-lg big:text-3xl">{run.touchdowns}</dd>
          </div>
          <div className="col-span-4 text-[#ffd166]">
            <dt className="sr-only">Down</dt>
            <dd className="uppercase">{downName(run)}</dd>
          </div>
        </dl>
      )}

      {/* The play card stays up during the play, beside the scoreboard or under it on narrow screens. */}
      {(phase === "ready" || phase === "live") && hud.call && !hud.carrying && (
        <div className="pointer-events-none absolute left-3 top-[6.75rem] w-32 border-4 border-[#0d1020] lg:top-3 lg:w-52 [@media(max-height:480px)_and_(min-width:840px)]:top-3 [@media(max-height:480px)]:w-32 big:w-80">
          <CallArt call={hud.call} defense={hud.dots} />
        </div>
      )}

      {phase === "huddle" && <PlayPicker calls={hud.choices} aimed={hud.aimed} onAim={game.aim} onPick={game.pick} />}

      <div
        role="status"
        className={`pointer-events-none absolute inset-x-0 px-4 text-center ${phase === "ready" ? "bottom-16 sm:bottom-3 [@media(max-height:480px)]:bottom-16" : ""}`}
        style={phase === "result" ? { top: hudBottom() } : undefined}
      >
        {phase === "result" && (
          <>
            <p className={`pixel-shout text-2xl sm:text-3xl big:text-5xl ${hud.good ? "text-[#ffd21f]" : "text-[#ff7d8a]"}`}>{hud.text}</p>
            {hud.note && <p className="pixel-shout text-xs text-white sm:text-sm big:text-xl">{hud.note}</p>}
          </>
        )}
        {phase === "ready" && hud.call && (
          <div className="pixel-box inline-block text-[10px] leading-loose sm:text-xs big:text-lg">
            <p className="uppercase text-[#ffd166]">{callName(hud.call)}</p>
            <p><ToSnap />
              {running ? ", then hit the gap" : TIPS[hud.play]}</p>
            {running && hud.crowd && <p className="text-[#ff7d8a]">They expect a run</p>}
          </div>
        )}
      </div>

      {phase !== "title" && phase !== "over" && (
        <button
          type="button"
          onClick={(event) => {
            if (event.detail) event.currentTarget.blur() // after a click, Space goes back to the game
            quit()
          }}
          onPointerDown={(event) => event.stopPropagation()}
          className={`pixel-box absolute bottom-3 left-3 text-[10px] big:text-base ${leaving ? "!bg-[#e0245e]" : ""}`}
        >
          {leaving ? "Sure?" : "Quit"}
        </button>
      )}

      <SoundButton className={`absolute bottom-3 ${phase === "title" || phase === "over" ? "left-3" : leaving ? "left-[6.5rem] sm:left-28 big:left-36" : "left-[5.75rem] sm:left-24 big:left-32"}`} />

      {phase === "huddle" && (
        <button
          type="button"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            if (event.detail) event.currentTarget.blur() // after a click, the keys go back to picking a play
            game.flip()
          }}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs big:text-lg"
        >
          Flip
          <span className="pointer-coarse:hidden"> (F)</span>
        </button>
      )}

      {phase === "ready" && !hud.changed && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={game.change}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs big:text-lg"
        >
          Change play
          <span className="pointer-coarse:hidden"> (R)</span>
        </button>
      )}

      {/* The finger that taps it can stay down and drag to steer. */}
      {phase === "live" && !hud.carrying && !hud.thrown && !running && (
        <button
          type="button"
          tabIndex={-1}
          onPointerDown={(event) => {
            event.preventDefault()
            event.stopPropagation()
            if (event.button !== 0) return
            game.scramble()
            // Pressed right after the snap, the run starts in a moment, and this finger steers it then.
            if (!game.now.play?.carry && game.now.queued !== "run") return
            input.startStick(event)
            canvas.current?.parentElement?.setPointerCapture(event.pointerId)
          }}
          className="pixel-box absolute bottom-3 right-3 text-[10px] sm:text-xs big:text-lg"
        >
          Scramble<span className="pointer-coarse:hidden"> (C)</span>
        </button>
      )}
      {phase === "live" && hud.carrying && (
        <div className="absolute bottom-3 right-3 flex flex-col gap-2 text-[10px] sm:flex-row sm:text-xs">
          {(["juke", "spin"] as const).map((kind, i) => (
            <button
              key={kind}
              type="button"
              tabIndex={-1}
              onPointerDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
                if (event.button === 0) game.dodge(kind)
              }}
              className="pixel-box min-h-12 min-w-16 capitalize"
            >
              {kind}
              <span className="pointer-coarse:hidden"> ({"QE"[i]})</span>
            </button>
          ))}
        </div>
      )}
      {phase === "live" && !hud.carrying && hud.tip && (
        <p className="pixel-shout pointer-events-none absolute inset-x-0 bottom-24 text-center text-xs text-[#ffd21f] sm:text-sm">{hud.tip}</p>
      )}
      {/* Right above the runner, where the player is looking */}
      {phase === "live" && hud.carrying && missed(hud.tip) && (
        <p className="pixel-shout pointer-events-none absolute inset-x-0 top-[40%] text-center text-sm text-[#ffd21f] sm:text-lg [@media(max-height:480px)]:top-[47%]">{hud.tip}</p>
      )}
      {phase === "live" && hud.carrying && !missed(hud.tip) && (
        <div className="pixel-shout pointer-events-none absolute inset-x-0 text-center text-[10px] text-white sm:text-xs" style={{ top: hudBottom() }}>
          {hud.tip ? (
            <p className="text-[#ffd21f]">{hud.tip}</p>
          ) : (
            hud.hint && (
              <p className={`pixel-box mx-auto mt-2 w-fit leading-relaxed ${hud.catching ? "[@media(max-height:480px)]:hidden" : ""}`}>
                <span className="pointer-coarse:hidden">WASD or arrows to run, Q to juke, E to spin</span>
                <span className="hidden pointer-coarse:inline">Drag to run</span>
                <span className="block text-[#ff9aa3]">Arrows point at tacklers. Bright red is close enough to juke</span>
              </p>
            )
          )}
          {hud.catching && <p className="run-cue mt-2 text-3xl text-[#ffd21f] sm:text-4xl [@media(max-height:480px)]:mt-0 [@media(max-height:480px)]:text-xl">RUN!</p>}
        </div>
      )}

      {(phase === "title" || phase === "over") && (
        <div className="absolute inset-0 flex touch-pan-y overflow-y-auto bg-[#0d1020]/60 p-3 max-[839px]:bottom-[3.75rem] [@media(max-height:480px)]:p-1">
          <div className={`pixel-box m-auto w-full big:[zoom:1.6] space-y-5 p-5 text-center [@media(max-height:660px)]:space-y-3 [@media(max-height:660px)]:p-3 [@media(max-height:480px)]:max-w-2xl [@media(max-height:480px)]:!space-y-1.5 [@media(max-height:480px)]:!p-2 ${phase === "title" && !listing && !barred ? "max-w-md md:max-w-3xl" : "max-w-md"}`}>
            {barred ? (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">PEOPLE ONLY</h1>
                <p className="text-xs leading-loose">This game is for people. Bots, agents and AI can&apos;t play it.</p>
              </>
            ) : phase === "title" && listing ? (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">TOP SCORES</h1>
                <TopScores boards={boards} mode={mode} />
              </>
            ) : phase === "title" ? (
              <>
                <h1 className="text-xl leading-relaxed text-[#ffd21f] sm:text-2xl [@media(max-height:480px)]:!text-lg [@media(max-height:480px)]:!leading-none">FOURTH &amp; ARSH</h1>
                <p className="text-xs leading-relaxed sm:text-sm [@media(max-height:480px)]:text-xs">Score as many points as you can in {DRIVE.runSeconds} seconds!</p>
                <p className="text-[10px] text-[#7fe9da] sm:text-xs">People only. No bots, agents or AI.</p>
                <p className="text-[10px] text-[#9fc3cc] [@media(max-height:660px)]:hidden">{pixelStyle.short}</p>
                <ul className="space-y-2 text-left text-[10px] leading-relaxed sm:text-xs [@media(max-height:480px)]:space-y-0.5 [@media(max-height:480px)]:text-[10px]">
                  <li className="[@media(max-height:480px)]:hidden">Throw with an open receiver&apos;s number, or hold it for a fast bullet</li>
                  <li>Reach the yellow line within 4 tries, or lose the ball, points and time</li>
                </ul>
                <Controls rows={KEYS} className="pointer-coarse:hidden" />
                <Controls rows={TOUCHES} className="hidden pointer-coarse:grid [@media(max-height:480px)]:grid-cols-[auto_1fr_auto_1fr_auto_1fr]" />
              </>
            ) : (
              <>
                <h1 className="text-lg leading-relaxed text-[#ffd21f]">THAT&apos;S THE GAME</h1>
                <p className="text-3xl">{run.score}</p>
                {record && <p className="text-xs text-[#7fe9da]">NEW BEST!</p>}
                <p className="text-[10px] leading-loose sm:text-xs">
                  Touchdowns: {run.touchdowns}
                  <br />
                  Passes: {hud.stats.caught} of {hud.stats.thrown}{hud.stats.picked > 0 && `, ${hud.stats.picked} picked off`}
                  <br />
                  Longest play: {hud.stats.longest} {hud.stats.longest === 1 ? "yard" : "yards"}
                  <br />
                  Your best on {mode}: {best[mode]}
                </p>
                <p className="text-[10px] leading-relaxed text-[#9fc3cc] sm:text-xs">Built by {profile.name}, a C++ and full-stack engineer.</p>
                {onBoard && entry === "unsaved" && <p className="text-[10px] text-[#ff7d8a] sm:text-xs">{DOWN}</p>}
                {onBoard && entry && entry !== "unsaved" && <EnterScore entry={entry} onSaved={setBoards} />}
                <TopScores boards={boards} mode={mode} />
              </>
            )}
            {!barred && (
              <div role="group" aria-label="Difficulty" className="grid grid-cols-2 gap-2 text-xs">
                {(["easy", "hard"] as const).map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    aria-pressed={mode === choice}
                    onClick={() => chooseMode(choice)}
                    className={`border-4 border-[#0d1020] p-2 [@media(max-height:480px)]:p-1 uppercase ${mode === choice ? "bg-[#00a792] text-white" : "bg-[#123c4c] text-[#9fc3cc]"}`}
                  >
                    {choice}
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-col gap-3 text-xs sm:text-sm [@media(max-height:480px)]:gap-1">
              {!barred && (
                <button ref={startButton} type="button" onClick={(event) => isAllowed(event.nativeEvent) && kickOff()} className="pixel-button [@media(max-height:480px)]:!py-1.5">
                  {phase === "title" ? "Kick off" : "Play again"}
                </button>
              )}
              <div className="flex justify-center gap-6 text-[10px] sm:text-xs">
                {phase === "title" && !barred && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!listing) load()
                      setListing(!listing)
                    }}
                    className="p-2 underline underline-offset-4 [@media(max-height:480px)]:p-1"
                  >
                    {listing ? "How to play" : "Top scores"}
                  </button>
                )}
                {phase === "over" && (
                  <button type="button" onClick={() => settled() && onMeet()} className="p-2 text-[#ffd21f] underline underline-offset-4 [@media(max-height:480px)]:p-1">
                    Meet Arsh
                  </button>
                )}
                <button type="button" onClick={() => settled() && onExit()} className="p-2 underline underline-offset-4 [@media(max-height:480px)]:p-1">
                  Back to town
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
