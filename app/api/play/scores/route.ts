import { NextResponse } from "next/server"
import { topScores } from "@/lib/scores"

export const dynamic = "force-dynamic"

/** The top scores in both modes, kept for half a minute so a busy day doesn't reach the database much. */
export async function GET() {
  try {
    return NextResponse.json(await topScores(), { headers: { "Cache-Control": "public, max-age=0, s-maxage=30" } })
  } catch (error) {
    console.error("Couldn't read the scores:", error)
    return NextResponse.json({ error: "Scores are unavailable right now." }, { status: 503 })
  }
}
