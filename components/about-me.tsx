import Image from "next/image"
import ProfileLinks from "@/components/profile-links"
import FeaturedProjects from "@/components/projects/featured-projects"
import Timeline from "@/components/timeline"
import { StackList } from "@/components/projects/project-card"
import { profile, provenSkills } from "@/lib/content"

export default function AboutMe() {
  return (
    <div className="max-w-3xl mx-auto py-8">
      <div className="panel mb-10 p-6 sm:p-8">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-8">
          <div className="w-40 h-40 overflow-hidden bg-secondary flex-shrink-0 rounded-lg">
            <Image
              src="/arshpatel.jpg"
              alt="Arsh Patel"
              width={160}
              height={160}
              className="object-cover"
            />
          </div>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight mb-1">Arsh Patel</h1>
            <p className="text-lg text-muted-foreground mb-5">{profile.title} · {profile.focus}</p>
            <div className="mb-6">
              <ProfileLinks />
            </div>
            <div className="space-y-4">
              {profile.bio.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              <p>
                I'm a big fantasy football fan.
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-10">
        <FeaturedProjects />
      </div>

      <h2 className="section-title">Experience and education</h2>
      <div className="panel p-6 sm:p-8">
        <Timeline />
      </div>

      <h2 className="section-title mt-10">Skills</h2>
      <dl className="panel space-y-5 p-6 sm:p-8">
        {provenSkills.map(({ category, skills }) => (
          <div key={category} className="gap-6 sm:flex">
            <dt className="mb-2 shrink-0 text-sm font-medium sm:mb-0 sm:w-44">{category}</dt>
            <dd>
              <StackList stack={skills.map((skill) => skill.name)} label={category} />
            </dd>
          </div>
        ))}
      </dl>

      <h2 className="section-title mt-10">Get in touch</h2>
      <div className="panel p-6 sm:p-8">
        <ProfileLinks />
      </div>
    </div>
  )
}
