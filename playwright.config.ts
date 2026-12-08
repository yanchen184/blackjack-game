import { defineConfig } from '@playwright/test'

const WEB_PORT = Number(process.env.BLACKJACK_WEB_PORT ?? 5293)
const HUB_PORT = Number(process.env.BLACKJACK_HUB_PORT ?? 8791)
const LOBBY_PORT = Number(process.env.BLACKJACK_LOBBY_PORT ?? HUB_PORT + 1)

export default defineConfig({
  testDir: 'tests',
  outputDir: 'artifacts/test-results',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}/`,
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      port: WEB_PORT,
      reuseExistingServer: !process.env.CI,
      env: {
        VITE_API_URL: `http://127.0.0.1:${HUB_PORT}`,
        VITE_WS_URL: `ws://127.0.0.1:${HUB_PORT}`,
        VITE_LOBBY_ORIGIN: `http://127.0.0.1:${LOBBY_PORT}`,
      },
    },
    {
      command: 'node tests/support/worker-server.mjs',
      url: `http://127.0.0.1:${HUB_PORT}/health`,
      timeout: 120_000,
      reuseExistingServer: !process.env.CI,
    },
  ],
})
