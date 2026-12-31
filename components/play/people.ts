// The game online is for people. Run locally, anyone can play, so AI can test it: those scores never reach the live board.

/** The live site always uses https, and a local server doesn't. */
const isOnline = () => location.protocol === "https:"

/** Whether this browser says a program is driving it, where that isn't allowed. */
export const isBarred = () => isOnline() && navigator.webdriver === true

/** False for a key or a tap made by a script, where that isn't allowed. */
export const isAllowed = (event: Event) => event.isTrusted || !isOnline()

let guarded = false

/** Gets Vercel's bot check ready. It only exists on the live site. */
export async function guard() {
  if (!isOnline() || guarded) return
  guarded = true
  const { initBotId } = await import("botid/client/core")
  initBotId({ protect: ["start", "score"].map((name) => ({ path: `/api/play/${name}`, method: "POST" })) })
}
