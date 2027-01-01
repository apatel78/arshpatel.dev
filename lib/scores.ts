import { database } from "./database"
import type { Mode } from "./game/config"
import { type Boards, TOP, type TopScore } from "./game/leaderboard"

// Where the top scores are kept: Postgres, or just memory on a computer without a database. Server only.

const KEPT = 100 // scores kept in each mode, so the table never grows

interface Saved extends TopScore {
  id: string
  mode: Mode
}

const shared = globalThis as { scoreMemory?: Saved[] }

const board = (rows: Saved[], mode: Mode, id: string | null): TopScore[] =>
  rows
    .filter((row) => row.mode === mode)
    .slice(0, TOP)
    .map(({ initials, score, touchdowns, ...row }) => ({ initials, score, touchdowns, ...(row.id === id && { mine: true }) }))

/** The top scores in both modes. id marks one as the player's own. */
export async function topScores(id: string | null = null): Promise<Boards> {
  const sql = database()
  const rows = sql
    ? await sql<Saved[]>`
        (SELECT id, mode, initials, score, touchdowns, created_at FROM scores WHERE mode = 'easy' ORDER BY score DESC, created_at LIMIT ${TOP})
        UNION ALL
        (SELECT id, mode, initials, score, touchdowns, created_at FROM scores WHERE mode = 'hard' ORDER BY score DESC, created_at LIMIT ${TOP})
        ORDER BY score DESC, created_at`
    : (shared.scoreMemory ?? [])
  return { easy: board([...rows], "easy", id), hard: board([...rows], "hard", id) }
}

/** Saves a run. The same run again changes nothing. */
export async function saveScore({ id, mode, initials, score, touchdowns }: Saved) {
  const sql = database()
  if (!sql) {
    const rows = (shared.scoreMemory ??= [])
    if (rows.some((row) => row.id === id)) return
    // Ties go to whoever got there first, and sorting keeps their order.
    shared.scoreMemory = [...rows, { id, mode, initials, score, touchdowns }].sort((a, b) => b.score - a.score)
    return
  }
  await sql`INSERT INTO scores (id, mode, initials, score, touchdowns) VALUES (${id}, ${mode}, ${initials}, ${score}, ${touchdowns}) ON CONFLICT (id) DO NOTHING`
  await sql`DELETE FROM scores WHERE id IN (SELECT id FROM scores WHERE mode = ${mode} ORDER BY score DESC, created_at OFFSET ${KEPT})`
}
