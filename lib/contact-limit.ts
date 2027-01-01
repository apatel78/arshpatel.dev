import { createHmac, randomUUID } from "node:crypto"
import { database, soon } from "./database"
import { visitorOf } from "./people"

// Keeps spam out of the inbox: a few messages a day from each visitor, and a cap for everyone together. Server only.

export const PER_VISITOR = 5 // a day
export const PER_DAY = 50 // from everyone
const DAY = 24 * 3600_000

interface Sent {
  id: string
  visitor: string
  at: number
}

const shared = globalThis as { contactSends?: Sent[] }

const code = (address: string) => createHmac("sha256", `contact ${process.env.DATABASE_URL ?? ""}`).update(visitorOf(address)).digest("base64url")

const full = (mine: number, all: number) => mine >= PER_VISITOR || all >= PER_DAY

function takeInMemory(sent: Sent) {
  const recent = (shared.contactSends ?? []).filter(({ at }) => at > sent.at - DAY)
  const over = full(recent.filter(({ visitor }) => visitor === sent.visitor).length, recent.length)
  shared.contactSends = over ? recent : [...recent, sent]
  return over ? null : { id: sent.id, last: recent.length + 1 === PER_DAY }
}

interface Place {
  id: string
  last: boolean // today's last one, for anyone
}

/** Takes one of today's places, or null when there are none left. Give it back if the message doesn't send. */
export async function takePlace(address: string, now = Date.now()): Promise<Place | null> {
  const sent = { id: randomUUID(), visitor: code(address), at: now }
  try {
    const sql = database()
    if (!sql) return takeInMemory(sent)
    return await soon<Place | null>(sql.begin(async (tx) => {
      // One at a time, so messages sent at the same moment can't all take the last place.
      await tx`SELECT pg_advisory_xact_lock(hashtext('contact_sends'))`
      await tx`DELETE FROM contact_sends WHERE sent_at < now() - interval '1 day'`
      const [{ mine, all }] = await tx<{ mine: number; all: number }[]>`
        SELECT count(*) FILTER (WHERE visitor = ${sent.visitor})::int AS mine, count(*)::int AS all FROM contact_sends`
      if (full(mine, all)) return null
      await tx`INSERT INTO contact_sends (id, visitor) VALUES (${sent.id}, ${sent.visitor})`
      return { id: sent.id, last: all + 1 === PER_DAY }
    }))
  } catch (error) {
    // A real message matters more than a perfect count.
    console.error("Contact form: couldn't count in the database, so counting on this server:", error)
    return takeInMemory(sent)
  }
}

export async function giveBack(id: string) {
  shared.contactSends = shared.contactSends?.filter((sent) => sent.id !== id)
  try {
    const sql = database()
    if (sql) await soon(sql`DELETE FROM contact_sends WHERE id = ${id}`.then(() => null))
  } catch (error) {
    console.error("Contact form: couldn't give a place back:", error)
  }
}
