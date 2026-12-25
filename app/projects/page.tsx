import type { Metadata } from "next"
import FeaturedProjects from "@/components/projects/featured-projects"
import { ProjectRow } from "@/components/projects/project-card"
import Tabs from "@/components/tabs"
import { olderProjects, otherProjects } from "@/lib/content"

export const metadata: Metadata = {
  title: "Projects",
  description: "Projects by Arsh Patel, including Lumaurel, FlexspotFF and vehicle software at ZF.",
}

export default function ProjectsPage() {
  return (
    <div className="container mx-auto px-4">
      <Tabs activeTab="projects" />
      <div className="mx-auto max-w-3xl space-y-12 py-8">
        <h1 className="sr-only">Projects</h1>
        <FeaturedProjects />
        <section aria-labelledby="more-heading">
          <h2 id="more-heading" className="mb-4 text-lg font-bold uppercase">
            More projects
          </h2>
          <ul className="space-y-4">
            {otherProjects.map((project) => (
              <ProjectRow key={project.slug} project={project} />
            ))}
          </ul>
        </section>
        <details>
          <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
            Older projects
          </summary>
          <ul className="mt-4 space-y-4">
            {olderProjects.map((project) => (
              <ProjectRow key={project.slug} project={project} />
            ))}
          </ul>
        </details>
      </div>
    </div>
  )
}
