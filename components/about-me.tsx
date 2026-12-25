import Image from "next/image"
import ProfileLinks from "@/components/profile-links"
import FeaturedProjects from "@/components/projects/featured-projects"

export default function AboutMe() {
  return (
    <div className="max-w-3xl mx-auto py-8">
      <div className="bg-card text-card-foreground rounded-xl p-6 mb-8">
        <div className="flex flex-col md:flex-row items-center md:items-start gap-8">
          <div className="w-40 h-40 rounded-full overflow-hidden bg-secondary flex-shrink-0">
            <Image
              src="/arshpatel.jpg"
              alt="Arsh Patel"
              width={160}
              height={160}
              className="object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold mb-2 text-primary dark:text-[#00E2C3]">Arsh Patel</h1>
            <p className="text-muted-foreground mb-4">Software Engineer</p>
            <div className="space-y-4">
              <p>
                I'm Arsh, a software engineer who works in C++ and across the full stack. I spent more than three years at ZF
                building safety-critical vehicle communication software, along with the web tools and test automation
                engineers used to ship it.
              </p>
              <p>
                Lately I've been building Lumaurel, a self-hosted personal finance app in Rust and React, and contributing
                new games to FlexspotFF, an open source fantasy football site.
              </p>
              <p>
                I'm a big fantasy football fan, so this site is styled after Sleeper. You can even set your own
                lineup of my skills.
              </p>
              <ProfileLinks />
            </div>
          </div>
        </div>
      </div>

      <div className="mb-8">
        <FeaturedProjects />
      </div>

      <h2 className="mb-4 text-lg font-bold uppercase">Experience and education</h2>
      <div className="bg-card text-card-foreground rounded-xl p-6">
        <div className="space-y-6">
          <div>
            <div className="flex justify-between items-start mb-1">
              <h3 className="font-medium text-foreground">Software Engineer</h3>
              <span className="text-primary text-sm">Jan 2023 - Sep 2026</span>
            </div>
            <p className="text-sm text-muted-foreground mb-2">ZF</p>
            <ul className="text-sm list-disc pl-5 space-y-1">
              <li>Owned the core communication codebase: real-time C++ that synchronizes data between safety-critical software modules.</li>
              <li>Maintained the network validation layer, using checksums and sequence tracking to catch corrupted, stale or missing data on 1-500 ms channels.</li>
              <li>Built a full-stack engineering platform with React, Node.js, GraphQL and PostgreSQL that saves 5,000 engineering hours a year across two teams.</li>
              <li>Built a test automation framework, including automatic test generation, used to eliminate regression defects across 9 engineering teams.</li>
            </ul>
          </div>

          <div>
            <div className="mb-1">
              <div className="flex justify-between items-baseline">
                <h3 className="font-medium text-foreground">Software Engineer Co-Op</h3>
                <span className="text-primary text-sm">Jan 2022 - Sep 2022</span>
              </div>
              <div className="flex justify-between items-baseline">
                <p className="text-sm text-muted-foreground">ZF</p>
                <span className="text-primary text-sm">May 2021 - Sep 2021</span>
              </div>
            </div>
            <ul className="text-sm list-disc pl-5 space-y-1">
              <li>Built a Python CI/CD pipeline that ran virtual ECU builds and tests from Git commits overnight, cutting debugging cycles by 50%.</li>
              <li>Cut code review preparation time by 50% with a workflow tool connecting Git, PTC Integrity and Jenkins.</li>
              <li>Developed a Python flashing tool with a simplified factory interface, so ECUs from a canceled contract could be safely reused.</li>
            </ul>
          </div>

          <div>
            <div className="flex justify-between items-start mb-1">
              <h3 className="font-medium text-foreground">B.S. in Computer Science Engineering</h3>
              <span className="text-primary text-sm">Dec 2022</span>
            </div>
            <p className="text-sm text-muted-foreground">University of Michigan</p>
          </div>

        </div>
      </div>
    </div>
  )
}
