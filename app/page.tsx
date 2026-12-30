import AboutMe from "@/components/about-me"
import PlayBanner from "@/components/play/play-banner"
import { profile, provenSkills } from "@/lib/content"

// Tells search engines who the site is about.
const person = {
  "@context": "https://schema.org",
  "@type": "Person",
  name: profile.name,
  jobTitle: profile.title,
  description: profile.description,
  url: profile.siteUrl,
  image: `${profile.siteUrl}/arshpatel.jpg`,
  sameAs: [profile.github, profile.linkedin],
  alumniOf: { "@type": "CollegeOrUniversity", name: "University of Michigan" },
  knowsAbout: provenSkills.flatMap(({ skills }) => skills.map(({ name }) => name)),
}

export default function Home() {
  return (
    <div className="container mx-auto px-4">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(person) }} />
      <PlayBanner />
      <AboutMe />
    </div>
  )
}
