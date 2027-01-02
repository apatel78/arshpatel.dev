import { revalidateTag } from "next/cache"
import { NextResponse } from "next/server"
import { soon } from "@/lib/database"
import { initialsFrom, replay } from "@/lib/game/leaderboard"
import { isBot, tooMany } from "@/lib/people"
import { saveScore, topScores } from "@/lib/scores"
import { readTicket } from "@/lib/tickets"

const LONGEST = 20_000 // characters, several times more than a full run needs
const no = (error: string, status: number) => NextResponse.json({ error }, { status })

/** Saves a finished run and sends back the new top scores. */
export async function POST(request: Request) {
  try {
    if (tooMany(request)) return no("Too many tries. Wait a minute.", 429)
    if (await isBot()) return no("People only.", 403)
    const text = await request.text()
    if (text.length > LONGEST) return no("That run doesn't add up.", 400)
    let body: Record<string, unknown> | null = null
    try {
      body = JSON.parse(text)
    } catch {
      // Turned away below
    }

    const initials = initialsFrom(body?.initials)
    if (!initials) return no("Pick three other letters.", 400)
    const ticket = readTicket(body?.ticket)
    const run = ticket && replay(body?.plays, ticket.elapsed)
    if (!run || run.score <= 0) return no("That run doesn't add up.", 400)

    // If either takes too long the player can try again: the same ticket never saves twice.
    await soon(saveScore({ id: ticket.id, mode: ticket.mode, initials, score: run.score, touchdowns: run.touchdowns }))
    revalidateTag("scores")
    return NextResponse.json(await soon(topScores(ticket.id)))
  } catch (error) {
    console.error("Couldn't save a score:", error)
    return no("Scores are unavailable right now.", 503)
  }
}
