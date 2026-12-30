"use client"

import { Moon, Sun } from "lucide-react"
import { useTheme } from "next-themes"

/** Shows what a click switches to: a sun in dark mode, a moon in light mode. */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      aria-label="Switch between light and dark mode"
      title="Light or dark mode"
      className="p-1 text-muted-foreground transition-colors hover:text-foreground"
    >
      {/* CSS picks the icon, so it's right before the page's scripts load. */}
      <Sun className="hidden h-5 w-5 dark:block" aria-hidden />
      <Moon className="h-5 w-5 dark:hidden" aria-hidden />
    </button>
  )
}
