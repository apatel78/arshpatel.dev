"use client"

import dynamic from "next/dynamic"

// Three.js is large, so it loads only on this page and only in the browser.
const Game = dynamic(() => import("./game"), {
  ssr: false,
  loading: () => <p className="p-8 text-center text-muted-foreground">Loading the field...</p>,
})

export default function GameLoader() {
  return <Game />
}
