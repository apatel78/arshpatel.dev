import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

// The same "@/" shortcut as tsconfig.json.
export default defineConfig({ resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } } })
