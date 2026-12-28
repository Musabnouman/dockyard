import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests: the finished pages, the real API, a real database, a real sign-in. They start
 * a Dockyard for themselves, or visit the one at DOCKYARD_URL (and leave their teams there).
 *
 * "npm run e2e" starts Playwright by its file name on purpose. Windows opens "projects" and
 * "Projects" as the same folder, but the usual short command then loads Playwright twice, once
 * per spelling, and finds no tests.
 */
declare const process: { env: Record<string, string | undefined> }; // all we need of Node.js
const running = process.env.DOCKYARD_URL;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  workers: 1, // a second browser fills the memory of a 16 GB laptop that also runs Docker
  forbidOnly: true,
  // Most tests need a few seconds. A busy laptop or a small build server needs a lot longer.
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: running ?? "http://127.0.0.1:8000",
    channel: "chrome",
    trace: "retain-on-failure",
  },
  webServer: running
    ? undefined
    : {
        // With a fresh, throwaway database. uv finds Python on every system.
        command: "uv run ../scripts/dev.py --e2e",
        url: "http://127.0.0.1:8000/api/version",
        timeout: 180_000,
        stdout: "pipe", // if it does not start, the reason is there
      },
});
