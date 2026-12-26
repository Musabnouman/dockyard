import react from "@vitejs/plugin-react";
import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";

const api = { target: "http://127.0.0.1:8001" };

export default defineConfig({
  plugins: [react()],
  server: {
    // scripts/dev.py: this page server takes Dockyard's usual address and passes API calls on,
    // so cookies and signing in work exactly as they do in production.
    host: "127.0.0.1",
    port: 8000,
    strictPort: true,
    proxy: { "/api": api, "/auth": api },
  },
  // Always separate files. Dockyard's content rules (api/src/dockyard_api/headers.py) forbid
  // files that are written into the page itself. The licences of everything that ends up in the
  // pages are shipped next to them.
  build: {
    assetsInlineLimit: 0,
    license: { fileName: "licences.md" },
    // React and the menus and windows fill one big file. A browser loads it once per version.
    chunkSizeWarningLimit: 800, // kB
  },
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    restoreMocks: true,
    api: { strictPort: false }, // tests may run in two folders at the same time
    testTimeout: 10_000,
    expect: { poll: { timeout: 3_000 } }, // the pretend API answers at once, so do not wait long
    browser: {
      // Real Chrome instead of an imitation: focus, forms and layout then behave as for people.
      enabled: true,
      headless: true,
      viewport: { width: 1280, height: 800 },
      provider: playwright({ launchOptions: { channel: "chrome" }, actionTimeout: 3_000 }),
      instances: [{ browser: "chromium" }],
    },
  },
});
