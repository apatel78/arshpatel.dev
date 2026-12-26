"use client"

import { useState } from "react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { FileText, Gamepad2, MessageSquare } from "lucide-react"
import ContactMeModal from "@/components/contact-me-modal"
import { ThemeToggleMenu } from "@/components/theme-toggle-menu"
import { profile } from "@/lib/content"

const iconClass = "h-6 w-6 text-muted-foreground transition-colors hover:text-foreground"

export default function Header() {
  const playing = usePathname() === "/play"
  const [contactOpen, setContactOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-header-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <div className="container mx-auto flex h-16 items-center justify-between px-4">
        <a href={profile.linkedin} target="_blank" rel="noopener noreferrer" className="flex items-center">
          <Image src="/arshpatel.jpg" alt="" width={32} height={32} className="mr-2 rounded-full" />
          <span className="font-semibold text-foreground">{profile.name}</span>
          <span className="sr-only"> on LinkedIn (opens in a new tab)</span>
        </a>
        <div className="flex items-center space-x-4">
          {!playing && (
            <Link
              href="/play"
              className="flex items-center gap-2 rounded bg-[#ffd166] px-3 py-1.5 font-bold text-[#0d1020] transition-colors hover:bg-[#ffe08a]"
            >
              <Gamepad2 className="h-5 w-5" aria-hidden />
              Play
            </Link>
          )}
          <a href={profile.resume} download aria-label="Download resume" title="Download resume">
            <FileText className={iconClass} />
          </a>
          <button type="button" onClick={() => setContactOpen(true)} aria-label="Contact me" title="Contact me">
            <MessageSquare className={iconClass} />
          </button>
          <ThemeToggleMenu />
        </div>
      </div>
      {contactOpen && <ContactMeModal onClose={() => setContactOpen(false)} />}
    </header>
  )
}
