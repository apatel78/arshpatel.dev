import { checkBotId } from "botid/server"

// Who can start a run and save a score. Server only.

const PER_MINUTE = 12
const shared = globalThis as { visits?: Map<string, number[]> }

/** Whether Vercel thinks this is a bot. It only works there, so anywhere else everyone counts as a person. */
export async function isBot() {
  return process.env.VERCEL ? (await checkBotId()).isBot : false
}

/** Whether this visitor is asking too often. Counted on each server, which is enough to stop a flood. */
export function tooMany(request: Request, now = Date.now()) {
  const visits = (shared.visits ??= new Map<string, number[]>())
  const who = request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local"
  const recent = (visits.get(who) ?? []).filter((at) => now - at < 60_000)
  if (visits.size > 5000) visits.clear()
  visits.set(who, [...recent, now].slice(-PER_MINUTE - 1))
  return recent.length >= PER_MINUTE
}
