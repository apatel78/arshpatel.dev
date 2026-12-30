"use client"

import { useState } from "react"
import { FileText, Mail } from "lucide-react"
import { FaGithub, FaLinkedin } from "react-icons/fa"
import ContactMeModal from "@/components/contact-me-modal"
import { profile } from "@/lib/content"

const linkClass = "btn !px-3"

export default function ProfileLinks() {
  const [contactOpen, setContactOpen] = useState(false)

  return (
    <>
      <div className="flex flex-wrap gap-2">
        <a href={profile.resume} download className={`${linkClass} btn-primary`}>
          <FileText className="h-4 w-4" />
          Resume
        </a>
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
      <p className="mt-3 text-sm">
        Email:{" "}
        <a href={`mailto:${profile.email}`} className="font-medium text-primary underline underline-offset-4">
          {profile.email}
        </a>
      </p>
      {contactOpen && <ContactMeModal onClose={() => setContactOpen(false)} />}
    </>
  )
}
