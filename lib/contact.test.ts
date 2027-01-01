import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LIMITS, mailLink, readMessage } from "./contact"
import { giveBack, PER_DAY, PER_VISITOR, takePlace } from "./contact-limit"
import { visitorOf } from "./people"
import { sendEmail } from "../components/actions/sendEmail"

const mail = vi.hoisted(() => ({ send: vi.fn(), login: vi.fn(), visitor: "1.1.1.1" }))
vi.mock("nodemailer", () => ({
  default: {
    createTransport: (options: unknown) => {
      mail.login(options)
      return { sendMail: mail.send }
    },
  },
}))
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": mail.visitor }) }))

const good = { name: "Sam Lee", email: "sam@example.com", subject: "A role", message: "Hi,\nare you free to talk?" }

describe("reading a message", () => {
  it("takes a good one and tidies it", () => {
    expect(readMessage({ ...good, name: "  Sam\r\nLee ", email: "sam@example.com\u200B", extra: 1 })).toEqual(good)
  })
  it("turns away missing, blank, long or odd ones", () => {
    for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
      for (const bad of [undefined, 5, "", "   ", "a".repeat(LIMITS[key] + 1)]) expect(readMessage({ ...good, [key]: bad }), key).toBeNull()
    }
    for (const email of ["sam", "sam@example", "a@b.com, c@d.com", "Sam <a@b.com>"]) expect(readMessage({ ...good, email }), email).toBeNull()
    for (const bad of [null, "x", 5, []]) expect(readMessage(bad)).toBeNull()
  })
})

it("puts what was typed in the email link, even a half emoji at the cut", () => {
  const link = new URL(mailLink("me@example.com", { subject: "A & B?", message: "one\ntwo" }))
  expect([link.pathname, link.searchParams.get("subject"), link.searchParams.get("body")]).toEqual(["me@example.com", "A & B?", "one\r\ntwo"])
  expect(() => mailLink("me@example.com", { subject: "", message: "a".repeat(1499) + "😀" })).not.toThrow()
})

const forget = () => delete (globalThis as { contactSends?: unknown }).contactSends

describe("the limits", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "")
    forget()
  })
  afterEach(() => vi.unstubAllEnvs())

  it("gives each visitor a few a day, and a place back when one didn't send", async () => {
    const places = []
    for (let i = 0; i <= PER_VISITOR; i++) places.push(await takePlace("1.1.1.1", 1000))
    expect(places.map(Boolean)).toEqual([...Array(PER_VISITOR).fill(true), false])
    expect(await takePlace("2.2.2.2", 1000)).toBeTruthy()
    await giveBack(places[0]!.id)
    expect(await takePlace("1.1.1.1", 1000)).toBeTruthy()
    expect(await takePlace("1.1.1.1", 1000)).toBeNull()
    expect(await takePlace("1.1.1.1", 1001 + 24 * 3600_000)).toBeTruthy()
  })
  it("caps the day for everyone together", async () => {
    for (let i = 1; i <= PER_DAY; i++) expect((await takePlace(`3.3.3.${i}`))?.last).toBe(i === PER_DAY)
    expect(await takePlace("4.4.4.4")).toBeNull()
  })
  it("counts a home's whole IPv6 block as one visitor", () => {
    expect(visitorOf("2001:db8:1:2:aaaa::1")).toBe(visitorOf("2001:0DB8:1:2:bbbb:c:d:e"))
    expect(visitorOf("2001:db8:1:3::1")).not.toBe(visitorOf("2001:db8:1:2::1"))
    expect([visitorOf("::1"), visitorOf("1.2.3.4")]).toEqual(["0:0:0:0", "1.2.3.4"])
  })
})

describe("sending", () => {
  const person = { ...good, extra: "", took: 20_000 }
  let log: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    vi.stubEnv("EMAIL_USER", "site@example.com")
    vi.stubEnv("EMAIL_PASS", "abcd efgh ijkl mnop")
    mail.send.mockReset().mockResolvedValue({})
    mail.login.mockReset()
    vi.stubEnv("DATABASE_URL", "")
    forget()
    log = vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    log.mockRestore()
  })

  it("sends, with replies going to the visitor and the password's spaces removed", async () => {
    expect(await sendEmail(person)).toEqual({ success: true })
    expect(mail.login.mock.calls[0][0]).toMatchObject({ service: "gmail", auth: { user: "site@example.com", pass: "abcdefghijklmnop" } })
    expect(mail.send.mock.calls[0][0]).toMatchObject({ replyTo: { name: "Sam Lee", address: "sam@example.com" }, subject: "Sam Lee - A role", text: good.message })
  })
  it("doesn't send a bad message", async () => {
    expect((await sendEmail({ ...person, email: "sam" })).success).toBe(false)
    expect(mail.send).not.toHaveBeenCalled()
  })
  it("says so when Gmail refuses the login, and logs how to fix it without the password", async () => {
    mail.send.mockRejectedValue(Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535 }))
    expect(await sendEmail(person)).toEqual({ success: false, error: "The form isn't working right now." })
    expect(String(log.mock.calls[0])).toContain("new app password")
    expect(String(log.mock.calls[0])).not.toMatch(/abcd/)
  })
  it("says so when the settings are missing", async () => {
    vi.stubEnv("EMAIL_PASS", "")
    expect((await sendEmail(person)).success).toBe(false)
  })
  it("stops a sixth message in a day, but not someone else's", async () => {
    const results = []
    for (let i = 0; i < 6; i++) results.push((await sendEmail(person)).success)
    expect(results).toEqual([true, true, true, true, true, false])
    mail.visitor = "2.2.2.2"
    expect((await sendEmail(person)).success).toBe(true)
  })
  it("doesn't use up the limit when sending fails", async () => {
    mail.send.mockRejectedValue(new Error("down"))
    for (let i = 0; i < 7; i++) await sendEmail(person)
    mail.send.mockResolvedValue({})
    expect((await sendEmail(person)).success).toBe(true)
  })
  it("turns away bots and piles of links", async () => {
    const links = (count: number) => Array(count).fill("https://www.example.com").join(" ")
    for (const bad of [good, { ...person, extra: "x" }, { ...person, took: 500 }, { ...person, took: NaN }, { ...person, message: links(6) }]) {
      expect((await sendEmail(bad)).success).toBe(false)
    }
    expect(mail.send).not.toHaveBeenCalled()
    expect((await sendEmail({ ...person, message: links(5) })).success).toBe(true)
  })
})
