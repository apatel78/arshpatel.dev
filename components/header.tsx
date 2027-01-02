"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { FileText, Gamepad2, MessageSquare } from "lucide-react"
import ContactMeModal from "@/components/contact-me-modal"
import { ThemeToggle } from "@/components/theme-toggle"
import { profile } from "@/lib/content"

const linkClass = "flex items-center gap-1.5 py-2 text-sm font-medium text-foreground transition-colors hover:text-primary"

export default function Header() {
  const playing = usePathname() === "/play"
  const [contactOpen, setContactOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-border bg-background/90 backdrop-blur">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <div className="container mx-auto flex h-full items-center justify-between px-4">
        <a href={profile.linkedin} target="_blank" rel="noopener noreferrer" className="flex items-center">
          <Image src="/arshpatel.jpg" alt="" width={32} height={32} className="mr-3 rounded-full" />
          <span className="whitespace-nowrap font-semibold text-foreground max-[389px]:sr-only">{profile.name}</span>
          <span className="sr-only"> on LinkedIn (opens in a new tab)</span>
        </a>
        <div className="flex items-center space-x-3 sm:space-x-5">
          {!playing && (
            <Link
              href="/play"
              prefetch={false}
              className="btn btn-primary !px-3 !py-1.5"
            >
              <Gamepad2 className="hidden h-5 w-5 sm:block" aria-hidden />
              Play
            </Link>
          )}
          <a href={profile.resume} download aria-label="Resume (download)" className={linkClass}>
            <FileText className="hidden h-4 w-4 sm:block" aria-hidden />
            Resume
          </a>
          <button type="button" onClick={() => setContactOpen(true)} aria-label="Contact me" className={linkClass}>
            <MessageSquare className="h-6 w-6 sm:h-4 sm:w-4" aria-hidden />
            <span className="hidden sm:inline">Contact</span>
          </button>
          <ThemeToggle />
        </div>
      </div>
      {contactOpen && <ContactMeModal onClose={() => setContactOpen(false)} />}
    </header>
  )
}
