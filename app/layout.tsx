import type React from "react"
import type { Metadata } from "next"
import { Inter } from "next/font/google"
import "./globals.css"
import Header from "../components/header"
import { ThemeProvider } from "../components/theme-provider"
import { Analytics } from "@vercel/analytics/react"
import { profile } from "@/lib/content"

const inter = Inter({ subsets: ["latin"] })

export const metadata: Metadata = {
  metadataBase: new URL(profile.siteUrl),
  title: { default: `${profile.name} | ${profile.title}`, template: `%s | ${profile.name}` },
  description: profile.description,
  openGraph: { type: "website", siteName: profile.name },
  twitter: { card: "summary_large_image" },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
          <div className="flex flex-col min-h-screen">
          <Header />
            <main id="main" className="flex-1 text-foreground">{children}</main>
            <footer className="border-t border-border py-4 text-center text-sm text-muted-foreground">
              <div className="container mx-auto">© {new Date().getFullYear()} Arsh Patel. All rights reserved.</div>
            </footer>
          </div>
          <Analytics />
        </ThemeProvider>
      </body>
    </html>
  )
}
