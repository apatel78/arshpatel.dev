import Image from "next/image"
import Link from "next/link"
import type { Project } from "@/lib/content"

export function StackList({ stack }: { stack: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Built with">
      {stack.map((item) => (
        <li key={item} className="rounded-full bg-background ring-1 ring-border px-2.5 py-1 text-xs text-muted-foreground">
          {item}
        </li>
      ))}
    </ul>
  )
}

export function ProjectLinks({ project }: { project: Project }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
      {project.links.map((link) => (
        <li key={link.href}>
          <a
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline-offset-4 hover:underline"
          >
            {link.label}
            <span className="sr-only"> for {project.name} (opens in a new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  )
}

export function FeaturedCard({ project }: { project: Project }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl bg-card text-card-foreground ring-1 ring-border transition hover:ring-primary focus-within:ring-2 focus-within:ring-primary">
      {project.image && (
        <Image
          src={project.image.src}
          alt=""
          width={project.image.width}
          height={project.image.height}
          sizes="(min-width: 768px) 768px, 100vw"
          className="aspect-[2/1] w-full border-b border-border object-cover object-top"
        />
      )}
      <div className="flex flex-1 flex-col gap-3 p-6">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{project.kind}</p>
        <h3 className="text-lg font-bold">
          {/* The link covers the whole card, so the card is one large target. */}
          <Link
            href={`/projects/${project.slug}`}
            className="outline-none after:absolute after:inset-0 group-hover:text-primary"
          >
            {project.name}
          </Link>
        </h3>
        <p className="text-sm">{project.summary}</p>
        <StackList stack={project.stack} />
      </div>
    </article>
  )
}

export function ProjectRow({ project }: { project: Project }) {
  return (
    <li className="space-y-3 rounded-xl bg-card p-6 text-card-foreground">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-bold">{project.name}</h3>
        <span className="text-sm text-primary">{project.dates}</span>
      </div>
      <p className="text-sm">{project.summary}</p>
      <StackList stack={project.stack} />
      <ProjectLinks project={project} />
    </li>
  )
}
