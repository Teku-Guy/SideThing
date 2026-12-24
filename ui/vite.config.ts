import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// Relative base, so the built files work from any folder a server puts them in.
export default defineConfig({
  base: "./",
  plugins: [react(), tailwindcss()],
  server: { port: 5199, strictPort: true },
  // Tests run without a page. One that needs it is named *.dom.test.tsx and asks for jsdom itself,
  // in its first line, so the others stay fast.
  test: { environment: "node", include: ["src/**/*.test.ts", "src/**/*.dom.test.tsx"] },
});
