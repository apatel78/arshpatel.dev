'use client' 

import type React from "react"
import { useState, useRef, useEffect } from "react"
import * as Dialog from "@radix-ui/react-dialog"
import { X, Send } from "lucide-react"
import { sendEmail } from "@/components/actions/sendEmail"
import { LIMITS, mailLink, type Message } from "@/lib/contact"
import { profile } from "@/lib/content"

interface ContactMeModalProps {
  onClose: () => void
}

export default function ContactMeModal({ onClose }: ContactMeModalProps) {
  const [formData, setFormData] = useState<Message>({
    name: "",
    email: "",
    subject: "",
    message: "",
  })

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitStatus, setSubmitStatus] = useState<'idle' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Two things that give bots away: a box people can't see, and how fast the form was filled in.
  const extra = useRef<HTMLInputElement>(null)
  const opened = useRef(0)

  // Whatever opened the form, so keyboard users return to it on close.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  useEffect(() => {
    opened.current = performance.now()
  }, [])

  const tooLong = formData.message.trim().length - LIMITS.message

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isSubmitting || tooLong > 0) return

    setIsSubmitting(true)
    setSubmitStatus('idle')
    setErrorMessage(null)

    // No answer at all, such as with no connection, counts as not sent.
    const result = await sendEmail({ ...formData, extra: extra.current?.value ?? "", took: performance.now() - opened.current }).catch(() => ({ success: false, error: "The form isn't working right now." }))

    setIsSubmitting(false)

    if (result.success) {
      setSubmitStatus('success')
    } else {
      // If autofill filled the hidden box, the next try should still work.
      if (extra.current) extra.current.value = ""
      setSubmitStatus('error')
      setErrorMessage(result.error || "An unknown error occurred.")
    }
  }

  return (
    <Dialog.Root open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70" />
      <Dialog.Content
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          opener?.focus()
        }}
        className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-lg border border-border bg-card text-card-foreground"
      >
        <div className="sticky top-0 bg-card border-b border-border p-4 flex justify-between items-center">
          <div className="flex items-center">
            <Dialog.Title className="text-lg font-semibold">Contact Me</Dialog.Title>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            disabled={isSubmitting}
            className="h-8 w-8 flex items-center justify-center text-muted-foreground hover:text-foreground disabled:opacity-50"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="p-6">
          {submitStatus === 'success' ? (
            <div className="text-center py-8">
              <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary mb-4">
                <Send className="h-8 w-8 text-primary-foreground" />
              </div>
              <h3 className="text-lg font-semibold mb-2 text-foreground">Message Sent!</h3>
              <p className="text-muted-foreground">Thanks for reaching out. I'll get back to you soon.</p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <p className="text-sm text-muted-foreground">
                Or email me at{" "}
                <a href={`mailto:${profile.email}`} className="font-medium text-primary underline underline-offset-4">
                  {profile.email}
                </a>
              </p>
              <div aria-hidden="true" className="absolute -left-[9999px]">
                <label htmlFor="extra">Leave this empty</label>
                <input ref={extra} type="text" id="extra" name="extra" tabIndex={-1} autoComplete="off" />
              </div>
              <div>
                <label htmlFor="name" className="block text-sm font-medium mb-1 text-foreground">
                  Name
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  value={formData.name}
                  maxLength={LIMITS.name}
                  onChange={handleChange}
                  required
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring text-foreground disabled:opacity-50"
                />
              </div>

              <div>
                <label htmlFor="email" className="block text-sm font-medium mb-1 text-foreground">
                  Email
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  value={formData.email}
                  maxLength={LIMITS.email}
                  onChange={handleChange}
                  required
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring text-foreground disabled:opacity-50"
                />
              </div>

              <div>
                <label htmlFor="subject" className="block text-sm font-medium mb-1 text-foreground">
                  Subject
                </label>
                <input
                  type="text"
                  id="subject"
                  name="subject"
                  value={formData.subject}
                  maxLength={LIMITS.subject}
                  onChange={handleChange}
                  required
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring text-foreground disabled:opacity-50"
                />
              </div>

              <div>
                <label htmlFor="message" className="block text-sm font-medium mb-1 text-foreground">
                  Message
                </label>
                <textarea
                  id="message"
                  name="message"
                  value={formData.message}
                  aria-describedby={tooLong > 0 ? "too-long" : undefined}
                  onChange={handleChange}
                  required
                  rows={4}
                  disabled={isSubmitting}
                  className="w-full px-3 py-2 bg-background border border-input rounded-md focus:outline-none focus:ring-2 focus:ring-ring text-foreground disabled:opacity-50"
                ></textarea>
                {tooLong > 0 && (
                  <p id="too-long" role="status" className="mt-1 text-sm text-destructive">
                    Your message is {tooLong.toLocaleString("en-US")} {tooLong === 1 ? "character" : "characters"} too long.
                  </p>
                )}
              </div>

              {submitStatus === 'error' && (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage} You can also{" "}
                  <a href={mailLink(profile.email, formData)} className="font-medium underline underline-offset-4">
                    email me at {profile.email}
                  </a>
                  .
                </p>
              )}

              <button
                type="submit"
                disabled={isSubmitting || tooLong > 0}
                className="btn btn-primary w-full flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <span>Sending...</span>
                ) : (
                  <>
                    <Send className="h-4 w-4 mr-2" />
                    Send Message
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
