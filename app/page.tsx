import AboutMe from "@/components/about-me"
import PlayBanner from "@/components/play/play-banner"
import Tabs from "@/components/tabs"

export default function Home() {
  return (
    <div className="container mx-auto px-4">
      <Tabs activeTab="about" />
      <PlayBanner />
      <AboutMe />
    </div>
  )
}
