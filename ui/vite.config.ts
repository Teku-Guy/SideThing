import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Relative base, so the built files work from any folder a server puts them in.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { port: 5199, strictPort: true },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
