import type { Metadata } from "next"
import Image from "next/image"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ProjectLinks, StackList } from "@/components/projects/project-card"
import Tabs from "@/components/tabs"
import { featuredProjects, getCaseStudy } from "@/lib/content"

type Props = { params: Promise<{ slug: string }> }

export const dynamicParams = false

export function generateStaticParams() {
  return featuredProjects.map(({ slug }) => ({ slug }))
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = getCaseStudy((await params).slug)
  return project ? { title: project.name, description: project.summary } : {}
}

export default async function CaseStudyPage({ params }: Props) {
  const project = getCaseStudy((await params).slug)
  if (!project?.caseStudy) notFound()
  const { problem, role, decisions, result } = project.caseStudy

  return (
    <div className="container mx-auto px-4">
      <Tabs activeTab="projects" />
      <article className="mx-auto max-w-3xl space-y-10 py-8">
        <header className="space-y-4">
          <Link href="/projects" className="text-sm text-muted-foreground hover:text-foreground">
            &larr; All projects
          </Link>
          <h1 className="text-3xl font-bold text-primary">{project.name}</h1>
          <p className="text-sm text-muted-foreground">
            {project.kind} · {project.dates}
          </p>
          <p className="text-lg">{project.summary}</p>
          <ProjectLinks project={project} />
        </header>

        {project.image && (
          <Image
            src={project.image.src}
            alt={project.image.alt}
            width={project.image.width}
            height={project.image.height}
            sizes="(min-width: 768px) 768px, 100vw"
            priority
            className="rounded-xl ring-1 ring-border"
          />
        )}

        <section className="space-y-3">
          <h2 className="text-xl font-bold">The problem</h2>
          <p>{problem}</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-bold">My role</h2>
          <p>{role}</p>
        </section>
        <section className="space-y-4">
          <h2 className="text-xl font-bold">What I built</h2>
          {decisions.map((decision) => (
            <div key={decision.title} className="rounded-xl bg-card p-6 text-card-foreground">
              <h3 className="mb-2 font-bold">{decision.title}</h3>
              <p className="text-sm leading-relaxed">{decision.body}</p>
            </div>
          ))}
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-bold">The result</h2>
          <p>{result}</p>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-bold">Built with</h2>
          <StackList stack={project.stack} />
        </section>
      </article>
    </div>
  )
}
