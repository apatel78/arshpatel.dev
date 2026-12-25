import { ImageResponse } from "next/og"
import { profile } from "@/lib/content"

export const alt = "Arsh Patel, software engineer. C++ and full-stack."
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: 96,
          background: "#1b1e27",
          color: "#ffffff",
          borderLeft: "24px solid #00e2c3",
        }}
      >
        <div style={{ fontSize: 96, fontWeight: 700 }}>{profile.name}</div>
        <div style={{ fontSize: 44, color: "#00e2c3", marginTop: 16 }}>{profile.title}</div>
        <div style={{ fontSize: 36, color: "#c1c4cd", marginTop: 32 }}>C++ and full-stack</div>
      </div>
    ),
    size,
  )
}
