import { FeaturedCard } from "@/components/projects/project-card"
import { featuredProjects } from "@/lib/content"

export default function FeaturedProjects() {
  return (
    <section id="work" aria-labelledby="featured-heading" className="scroll-mt-24">
      <h2 id="featured-heading" className="section-title">
        Featured work
      </h2>
      <div className="grid gap-6 md:grid-cols-2">
        {featuredProjects.map((project) => (
          <FeaturedCard key={project.slug} project={project} />
        ))}
      </div>
    </section>
  )
}
