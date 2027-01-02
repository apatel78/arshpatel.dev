import { unstable_cache } from "next/cache"
import { NextResponse } from "next/server"
import { soon } from "@/lib/database"
import { topScores } from "@/lib/scores"

export const dynamic = "force-dynamic"

// Kept for half a minute so a busy day doesn't reach the database much, and thrown away as soon as someone saves a score.
const boards = unstable_cache(() => soon(topScores()), ["scores"], { revalidate: 30, tags: ["scores"] })

/** The top scores in both modes. Nothing else may keep a copy, or a player who reloads right after saving wouldn't see their score. */
export async function GET() {
  try {
    return NextResponse.json(await boards(), { headers: { "Cache-Control": "no-store" } })
  } catch (error) {
    console.error("Couldn't read the scores:", error)
    return NextResponse.json({ error: "Scores are unavailable right now." }, { status: 503 })
  }
}
