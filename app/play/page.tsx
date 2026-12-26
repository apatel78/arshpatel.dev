import type { Metadata } from "next"
import World from "@/components/play/world"

export const metadata: Metadata = {
  title: "Play",
  description: "Walk around a pixel town to see my projects, or head to the stadium and play some football.",
}

export default function PlayPage() {
  return <World />
}
