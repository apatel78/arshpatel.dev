// What the contact form can send. The server checks it again, since a request doesn't have to come from the form.

export interface Message {
  name: string
  email: string
  subject: string
  message: string
}

/** The most characters each box takes. */
export const LIMITS: Record<keyof Message, number> = { name: 100, email: 200, subject: 150, message: 10_000 }

/** The message with its edges tidied, or null if something is missing, too long or not an email address. */
export function readMessage(input: unknown): Message | null {
  if (typeof input !== "object" || input === null) return null
  const read = {} as Message
  for (const key of Object.keys(LIMITS) as (keyof Message)[]) {
    const value = (input as Record<string, unknown>)[key]
    if (typeof value !== "string") return null
    // Only the message itself can have more than one line.
    read[key] = (key === "message" ? value : value.replace(/[\u200B\u2060\uFEFF]/g, "").replace(/\s+/g, " ")).trim()
    if (!read[key] || read[key].length > LIMITS[key]) return null
  }
  return /^[^\s@<>,;:"]+@[^\s@<>,;:"]+\.[^\s@<>,;:"]+$/.test(read.email) ? read : null
}

export const MOST_LINKS = 5
export const tooManyLinks = ({ message }: Message) => (message.match(/https?:\/\/(?:www\.)?|www\./gi) ?? []).length > MOST_LINKS

const QUICKEST = 3000 // milliseconds a person needs, at the very least, to fill in the form

/** Signs of a bot: it filled in the box people can't see, or finished sooner than anyone could. */
export function looksAutomated(input: unknown) {
  const { extra, took } = (input ?? {}) as Record<string, unknown>
  return extra !== "" || typeof took !== "number" || !(took >= QUICKEST)
}

/** A link that opens the visitor's own email app with what they typed already in it. Long messages are cut, since links can only be so long. */
export const mailLink = (to: string, { subject, message }: Pick<Message, "subject" | "message">) =>
  `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.slice(0, 1500).replace(/[\uD800-\uDBFF]$/, "").replace(/\r?\n/g, "\r\n"))}`
