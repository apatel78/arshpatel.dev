"use client"

import { useState } from "react"
import Link from "next/link"
import * as Dialog from "@radix-ui/react-dialog"
import { X } from "lucide-react"
import { ProjectLinks, ProjectRow, StackList } from "@/components/projects/project-card"
import Timeline from "@/components/timeline"
import { pixelFont } from "@/lib/fonts"
import { getCaseStudy, olderProjects, otherProjects, profile, skillGroups } from "@/lib/content"

export function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  // Whatever opened the panel, so keyboard users return to it on close.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            opener?.focus()
          }}
          className="fixed left-1/2 top-1/2 z-50 flex max-h-[85dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col border-4 border-[#0d1020] bg-card text-card-foreground shadow-[0_0_0_4px_#00c9ae]"
        >
          <div className="flex items-center justify-between gap-4 bg-[#0b2b38] p-4 text-white">
            <Dialog.Title className={`${pixelFont.className} text-sm leading-relaxed text-[#ffd166] sm:text-base`}>{title}</Dialog.Title>
            <Dialog.Close aria-label="Close" className="p-1 hover:text-[#ffd166]">
              <X className="h-6 w-6" />
            </Dialog.Close>
          </div>
          <div className="space-y-5 overflow-y-auto p-5 sm:p-6">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

const linkClass = "font-medium text-primary underline-offset-4 hover:underline"

export function ProjectPanel({ slug, onClose }: { slug: string; onClose: () => void }) {
  const project = getCaseStudy(slug)
  if (!project?.caseStudy) return null
  return (
    <Panel title={project.name} onClose={onClose}>
      <p className="text-sm text-muted-foreground">
        {project.kind} · {project.dates}
      </p>
      <p className="text-lg">{project.summary}</p>
      <StackList stack={project.stack} />
      <ul className="space-y-3">
        {project.caseStudy.decisions.map(({ title, body }) => (
          <li key={title} className="border-l-4 border-primary bg-background p-4">
            <h3 className="mb-1 font-bold">{title}</h3>
            <p className="text-sm leading-relaxed">{body}</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <Link href={`/projects/${project.slug}`} className={linkClass}>
          Read the full case study
        </Link>
        <ProjectLinks project={project} />
      </div>
    </Panel>
  )
}

export function WorkshopPanel({ onClose }: { onClose: () => void }) {
  return (
    <Panel title="Workshop" onClose={onClose}>
      <ul className="space-y-4 [&>li]:rounded-none [&>li]:bg-background [&>li]:p-4">
        {[...otherProjects, ...olderProjects].map((project) => (
          <ProjectRow key={project.slug} project={project} />
        ))}
      </ul>
    </Panel>
  )
}

const houseTitle = `${pixelFont.className} mb-4 text-xs leading-relaxed text-primary`

export function HousePanel({ onClose }: { onClose: () => void }) {
  return (
    <Panel title="Meet Arsh" onClose={onClose}>
      {profile.bio.map((paragraph) => (
        <p key={paragraph}>{paragraph}</p>
      ))}
      <ul className="flex flex-wrap gap-x-6 gap-y-3 text-sm">
        <li><a href={profile.resume} download className={linkClass}>Download resume</a></li>
        <li><a href={`mailto:${profile.email}`} className={linkClass}>{profile.email}</a></li>
        <li><a href={profile.github} target="_blank" rel="noopener noreferrer" className={linkClass}>GitHub</a></li>
        <li><a href={profile.linkedin} target="_blank" rel="noopener noreferrer" className={linkClass}>LinkedIn</a></li>
      </ul>
      <section className="border-t-4 border-border pt-5">
        <h3 className={houseTitle}>Experience and education</h3>
        <Timeline />
      </section>
      <section className="border-t-4 border-border pt-5">
        <h3 className={houseTitle}>Skills</h3>
        <div className="space-y-5">
          {skillGroups.map(({ category, skills }) => (
            <div key={category}>
              <h4 className="mb-2 text-sm font-bold">{category}</h4>
              <ul className="grid gap-2 sm:grid-cols-2">
                {skills.map((skill) => (
                  <li key={skill.name} className="border-l-4 border-primary bg-background px-3 py-2 text-sm">
                    <span className="font-medium">{skill.name}</span>
                    {skill.usedIn && <span className="block text-xs text-muted-foreground">{skill.usedIn}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </Panel>
  )
}
