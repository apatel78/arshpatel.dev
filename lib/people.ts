import { checkBotId } from "botid/server"

// Who can start a run and save a score. Server only.

const PER_MINUTE = 12
const shared = globalThis as { visits?: Map<string, number[]> }

/** Whether Vercel thinks this is a bot. It only works there, so anywhere else everyone counts as a person. */
export async function isBot() {
  return process.env.VERCEL ? (await checkBotId()).isBot : false
}

/** Where a request came from. Vercel sets this itself, so a visitor can't make one up. */
export const addressOf = (headers: Pick<Headers, "get">) => headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"

/** One visitor's address. A home gets a whole block of the newer kind (IPv6), so those count by block. */
export function visitorOf(address: string) {
  if (!address.includes(":") || address.includes(".")) return address
  const [start, end] = address.toLowerCase().split("::")
  const groups = start ? start.split(":") : []
  const last = end ? end.split(":") : []
  if (end !== undefined) while (groups.length + last.length < 8) groups.push("0")
  return [...groups, ...last].slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":")
}

/** Whether this visitor is asking too often. Counted on each server, which is enough to stop a flood. */
export function tooMany(request: Request, now = Date.now()) {
  const visits = (shared.visits ??= new Map<string, number[]>())
  const who = visitorOf(addressOf(request.headers))
  const recent = (visits.get(who) ?? []).filter((at) => now - at < 60_000)
  if (visits.size > 5000) visits.clear()
  visits.set(who, [...recent, now].slice(-PER_MINUTE - 1))
  return recent.length >= PER_MINUTE
}
