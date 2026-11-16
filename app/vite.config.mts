import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Renderer only. Main and preload are compiled by tsc (tsconfig.node.json).
export default defineConfig({
  root: "src/renderer",
  base: "./",
  plugins: [react()],
  build: {
    outDir: "../../dist",
    emptyOutDir: true,
  },
  server: {
    host: "127.0.0.1",
    strictPort: false,
  },
  test: {
    root: ".",
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
