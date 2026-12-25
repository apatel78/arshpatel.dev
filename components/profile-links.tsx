"use client"

import { useState } from "react"
import { Mail } from "lucide-react"
import { FaGithub, FaLinkedin } from "react-icons/fa"
import ContactMeModal from "@/components/contact-me-modal"
import { profile } from "@/lib/content"

const linkClass =
  "inline-flex items-center gap-2 rounded-full bg-muted px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-primary hover:text-primary-foreground"

export default function ProfileLinks() {
  const [contactOpen, setContactOpen] = useState(false)

  return (
    <>
      <div className="flex flex-wrap gap-3">
        <a href={profile.github} target="_blank" rel="noopener noreferrer" className={linkClass}>
          <FaGithub className="h-4 w-4" />
          GitHub
        </a>
        <a href={profile.linkedin} target="_blank" rel="noopener noreferrer" className={linkClass}>
          <FaLinkedin className="h-4 w-4" />
          LinkedIn
        </a>
        <button type="button" onClick={() => setContactOpen(true)} className={linkClass}>
          <Mail className="h-4 w-4" />
          Contact
        </button>
      </div>
      {contactOpen && <ContactMeModal onClose={() => setContactOpen(false)} />}
    </>
  )
}
