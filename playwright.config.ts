import { defineConfig } from '@playwright/test'

const WEB_PORT = Number(process.env.BLACKJACK_WEB_PORT ?? 5293)

export default defineConfig({
  testDir: 'tests',
  outputDir: 'dist/test-results',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}/blackjack-game/`,
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: `npx vite --port ${WEB_PORT} --strictPort`,
    port: WEB_PORT,
    env: { VITE_API_URL: 'http://127.0.0.1:8791', VITE_WS_URL: 'ws://127.0.0.1:8791' },
  },
})
