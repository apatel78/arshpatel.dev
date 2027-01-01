import { NextResponse } from "next/server"
import { isMode } from "@/lib/game/leaderboard"
import { isBot, tooMany } from "@/lib/people"
import { newTicket } from "@/lib/tickets"

/** Starts a run: a signed ticket for a person, and a no for a bot. */
export async function POST(request: Request) {
  try {
    if (tooMany(request)) return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 })
    const mode = (await request.json().catch(() => null))?.mode
    if (!isMode(mode)) return NextResponse.json({ error: "Pick easy or hard." }, { status: 400 })
    if (await isBot()) return NextResponse.json({ error: "People only." }, { status: 403 })
    return NextResponse.json({ ticket: newTicket(mode) })
  } catch (error) {
    console.error("Couldn't start a run:", error)
    return NextResponse.json({ error: "Scores are unavailable right now." }, { status: 503 })
  }
}
