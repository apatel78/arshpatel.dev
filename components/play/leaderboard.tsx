import { type FormEvent, useCallback, useEffect, useRef, useState } from "react"
import type { Mode } from "@/lib/game/config"
import { type Boards, initialsFrom, type Played, TOP } from "@/lib/game/leaderboard"

export const DOWN = "Scores are unavailable right now."
const NAME_KEY = "fourth-and-arsh-initials"

/** A finished run that can go on the board. */
export interface Entry {
  ticket: string
  plays: Played[]
}

const PATIENCE = 10_000 // milliseconds

/** Asks the server, and gives up after a while. The bot check can wait forever when something blocks it, like an ad blocker. */
const ask = (name: "start" | "score", body: object) =>
  Promise.race([
    fetch(`/api/play/${name}`, { method: "POST", body: JSON.stringify(body) }),
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error("No answer")), PATIENCE)),
  ])

/** Asks for a ticket. "bot" means this one can't play, and null means the run can't be saved. */
export async function startTicket(mode: Mode): Promise<{ ticket: string } | "bot" | null> {
  try {
    const answer = await ask("start", { mode })
    if (answer.status === 403) return "bot"
    return answer.ok ? await answer.json() : null
  } catch {
    return null
  }
}

/** The boards, once they've been asked for. "down" when they can't be read. */
export function useBoards() {
  const [boards, setBoards] = useState<Boards | "down" | null>(null)
  const load = useCallback(async () => {
    try {
      const answer = await fetch("/api/play/scores")
      setBoards(answer.ok ? await answer.json() : "down")
    } catch {
      setBoards("down")
    }
  }, [])
  return { boards, setBoards, load }
}

export function TopScores({ boards, mode }: { boards: Boards | "down" | null; mode: Mode }) {
  if (!boards || boards === "down") return <p className="py-4 text-[10px] sm:text-xs">{boards ? DOWN : "Loading scores..."}</p>
  const rows = boards[mode]
  return (
    <div className="text-[10px] sm:text-xs">
      <h2 className="mb-2 uppercase text-[#7fe9da]">
        Top {TOP} on {mode}
      </h2>
      {rows.length === 0 ? (
        <p className="py-4">No scores yet. Be the first!</p>
      ) : (
        <ol className="grid grid-flow-col grid-cols-2 grid-rows-5 gap-x-2 gap-y-1">
          {rows.map(({ initials, score, mine }, i) => (
            <li key={i} className={`grid grid-cols-[1.75rem_1fr_auto] px-2 py-1 text-left ${mine ? "bg-[#ffd21f] text-[#0d1020]" : "bg-[#0d1020]"}`}>
              <span>{i + 1}</span>
              <span>{initials}</span>
              <span>{score}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/** Three letters and a button. */
export function EnterScore({ entry, onSaved }: { entry: Entry; onSaved: (boards: Boards) => void }) {
  const [initials, setInitials] = useState(() => {
    try {
      return localStorage.getItem(NAME_KEY) ?? ""
    } catch {
      return ""
    }
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const box = useRef<HTMLInputElement>(null)

  // Ready to type, except on a phone, where the keyboard would cover the score.
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) box.current?.focus()
  }, [])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (saving) return
    if (!initialsFrom(initials)) return setError(initials.length < 3 ? "Type three letters." : "Pick three other letters.")
    setSaving(true)
    setError("")
    try {
      const answer = await ask("score", { ...entry, initials })
      const body = await answer.json()
      if (answer.ok) {
        try {
          localStorage.setItem(NAME_KEY, initials)
        } catch {
          // Not remembered, which is fine.
        }
        return onSaved(body)
      }
      setError(body.error ?? DOWN)
    } catch {
      setError(DOWN)
    }
    setSaving(false)
  }

  return (
    <form onSubmit={save} className="space-y-2 text-[10px] sm:text-xs">
      <label htmlFor="initials" className="block text-[#ffd21f]">
        You made the top {TOP}! Your initials:
      </label>
      <div className="flex justify-center gap-2">
        <input
          ref={box}
          id="initials"
          value={initials}
          onChange={(event) => setInitials(event.target.value.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3))}
          onKeyDown={(event) => event.stopPropagation()} // typing isn't playing
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          className="w-28 border-4 border-[#0d1020] bg-white p-2 text-center text-base uppercase tracking-widest text-[#0d1020]"
        />
        <button type="submit" disabled={saving} className="border-4 border-[#0d1020] bg-[#00a792] px-4 text-white disabled:opacity-60">
          {saving ? "Saving" : "Save"}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-[#ff7d8a]">
          {error}
        </p>
      )}
    </form>
  )
}
