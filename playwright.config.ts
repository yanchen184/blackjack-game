import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  outputDir: 'dist/test-results',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5293/blackjack-game/',
    viewport: { width: 1280, height: 900 },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx vite --port 5293 --strictPort',
    port: 5293,
    env: { VITE_API_URL: 'http://127.0.0.1:8791', VITE_WS_URL: 'ws://127.0.0.1:8791' },
  },
})
