import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import { profile } from "@/lib/content"

export const alt = "Arsh Patel, software engineer. C++ and full-stack."
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default async function OpengraphImage() {
  const town = await readFile(join(process.cwd(), "public/play/town.png"), "base64")
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0d1320", color: "#e6eaf2" }}>
        <img src={`data:image/png;base64,${town}`} alt="" width={1200} height={438} style={{ imageRendering: "pixelated" }} />
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", padding: "0 48px", borderTop: "1px solid #293348" }}>
          <div style={{ fontSize: 76, fontWeight: 700 }}>{profile.name}</div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
            <div style={{ fontSize: 38 }}>{profile.title}</div>
            <div style={{ fontSize: 32, color: "#f0bd57", marginTop: 6 }}>C++ and full-stack</div>
          </div>
        </div>
      </div>
    ),
    size,
  )
}
