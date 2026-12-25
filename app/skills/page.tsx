import type { Metadata } from "next"
import SkillsList from "@/components/skills-list"
import Tabs from "@/components/tabs"

export const metadata: Metadata = {
  title: "Skills",
  description: "Languages, frameworks and tools Arsh Patel works with, and where each was used.",
}

export default function SkillsPage() {
  return (
    <div className="container mx-auto px-4">
      <Tabs activeTab="skills" />
      <h1 className="sr-only">Skills</h1>
      <SkillsList />
    </div>
  )
}
