import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

// Forge serves the build from a sub-path, so every asset URL must be relative (base "./").
// `vite --mode preview` swaps the Forge bridge for a mock so screens can be viewed in any browser.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [react(), tailwindcss()],
  resolve:
    mode === "preview"
      ? {
          alias: {
            "@forge/bridge": fileURLToPath(new URL("./dev/mock-bridge.ts", import.meta.url)),
          },
        }
      : undefined,
  build: { outDir: "dist", emptyOutDir: true, assetsInlineLimit: 0, cssCodeSplit: false },
}));
