import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto"
import type { Mode } from "./game/config"
import { isMode, TICKET_HOURS } from "./game/leaderboard"

// A run starts with a ticket from the server, signed so its start time can't be changed. Server only.

// Routes can be loaded separately, so what they share lives here.
const shared = globalThis as { ticketKey?: Buffer }

/** Made from the database's address, which is already a secret, so there's only one setting to look after. */
function key() {
  const secret = process.env.DATABASE_URL
  if (secret) return createHash("sha256").update(`tickets ${secret}`).digest()
  return (shared.ticketKey ??= randomBytes(32))
}

const sign = (text: string) => createHmac("sha256", key()).update(text).digest("base64url")

export function newTicket(mode: Mode, now = Date.now()) {
  const text = `${randomUUID()}.${mode}.${now}`
  return `${text}.${sign(text)}`
}

/** What a ticket says, or null if it's old or wasn't made here. */
export function readTicket(input: unknown, now = Date.now()) {
  if (typeof input !== "string" || input.length > 200) return null
  const cut = input.lastIndexOf(".")
  const text = input.slice(0, cut)
  const given = Buffer.from(input.slice(cut + 1))
  const real = Buffer.from(sign(text))
  if (cut < 0 || given.length !== real.length || !timingSafeEqual(given, real)) return null
  const [id, mode, start] = text.split(".")
  const elapsed = (now - Number(start)) / 1000
  return isMode(mode) && elapsed >= 0 && elapsed <= TICKET_HOURS * 3600 ? { id, mode, elapsed } : null
}
