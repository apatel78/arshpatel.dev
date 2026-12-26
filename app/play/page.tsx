import type { Metadata } from "next"
import GameLoader from "@/components/play/game-loader"

// Hidden from search engines and not linked anywhere until the Day 5 launch.
export const metadata: Metadata = {
  title: "Play",
  robots: { index: false, follow: false },
}

export default function PlayPage() {
  return <GameLoader />
}
