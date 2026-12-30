import Image from "next/image"
import Link from "next/link"
import type { Project } from "@/lib/content"

export function StackList({ stack, label = "Built with" }: { stack: string[]; label?: string }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label={label}>
      {stack.map((item) => (
        <li key={item} className="tag">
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
    <article className="group panel relative flex flex-col overflow-hidden transition-colors focus-within:border-primary focus-within:ring-1 focus-within:ring-primary hover:border-primary">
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
      {!project.image && project.art && (
        <Image
          src={project.art}
          alt=""
          width={136}
          height={68}
          unoptimized
          className="aspect-[2/1] w-full border-b border-border object-cover [image-rendering:pixelated]"
        />
      )}
      <div className="flex flex-1 flex-col gap-3 p-6">
        <p className="text-xs font-medium text-muted-foreground">{project.kind}</p>
        <h3 className="text-lg font-semibold">
          {/* The link covers the whole card, so the card is one large target. */}
          <Link
            href={`/projects/${project.slug}`}
            className="outline-none after:absolute after:inset-0 group-hover:text-primary"
          >
            {project.name}
            <span aria-hidden className="ml-2 inline-block text-primary opacity-0 transition group-hover:translate-x-1 group-hover:opacity-100">
              &rarr;
            </span>
          </Link>
        </h3>
        <p className="text-sm">{project.summary}</p>
        <div className="mt-auto pt-1">
          <StackList stack={project.stack} />
        </div>
      </div>
    </article>
  )
}

export function ProjectRow({ project }: { project: Project }) {
  return (
    <li className="panel space-y-3 p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-semibold">{project.name}</h3>
        <span className="text-sm text-primary">{project.dates}</span>
      </div>
      <p className="text-sm">{project.summary}</p>
      <StackList stack={project.stack} />
      <ProjectLinks project={project} />
    </li>
  )
}
