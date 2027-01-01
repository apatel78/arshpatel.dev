'use server'

import { headers } from "next/headers"
import nodemailer from "nodemailer"
import { LIMITS, looksAutomated, MOST_LINKS, readMessage, tooManyLinks } from "@/lib/contact"
import { giveBack, takePlace } from "@/lib/contact-limit"
import { profile } from "@/lib/content"
import { addressOf } from "@/lib/people"

export async function sendEmail(input: unknown): Promise<{ success: boolean; error?: string }> {
  const message = readMessage(input)
  if (!message) return { success: false, error: `Please fill in every box, check your email address, and keep the message under ${LIMITS.message.toLocaleString("en-US")} characters.` }
  if (tooManyLinks(message)) return { success: false, error: `Please use ${MOST_LINKS} links or fewer.` }
  if (looksAutomated(input)) return { success: false, error: "That was sent too quickly. Please try again in a few seconds." }

  const user = process.env.EMAIL_USER?.trim()
  // Google shows app passwords with spaces that aren't part of them.
  const pass = process.env.EMAIL_PASS?.replace(/\s/g, "")
  if (!user || !pass) {
    console.error("Contact form: EMAIL_USER or EMAIL_PASS isn't set.")
    return { success: false, error: "The form isn't working right now." }
  }

  const place = await takePlace(addressOf(await headers()))
  if (!place) console.warn("Contact form: turned a message away, since a daily limit was reached.")
  if (!place) return { success: false, error: "The form has reached its limit for today." }

  try {
    await nodemailer.createTransport({ service: "gmail", auth: { user, pass }, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000 }).sendMail({
      from: user,
      to: profile.email,
      replyTo: { name: message.name, address: message.email },
      subject: `${message.name} - ${message.subject}`,
      text: place.last ? `${message.message}\n\n---\nFrom your website: this was the last message the form takes today. It opens again within a day.` : message.message,
    })
    return { success: true }
  } catch (error) {
    await giveBack(place.id)
    const { code, responseCode } = error as { code?: string; responseCode?: number }
    console.error(
      code === "EAUTH"
        ? `Contact form: Gmail refused the login (${responseCode}). Make a new app password and update EMAIL_PASS.`
        : "Contact form: couldn't send.",
      code === "EAUTH" ? "" : error
    )
    return { success: false, error: "The form isn't working right now." }
  }
}
