/**
 * Playwright webServer：以測試模式啟動 wrangler dev，輸出同時寫到 WORKER_LOG（hub.log() 讀這個檔）。
 */
import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync } from 'node:fs'
import path from 'node:path'

const hubPort = process.env.BLACKJACK_HUB_PORT ?? '8791'
const lobbyPort = process.env.BLACKJACK_LOBBY_PORT ?? String(Number(hubPort) + 1)
const logFile = path.resolve(process.env.WORKER_LOG ?? '.wrangler/test/worker.log')

mkdirSync(path.dirname(logFile), { recursive: true })
const log = createWriteStream(logFile)
const child = spawn(
  process.execPath,
  [
    'node_modules/wrangler/bin/wrangler.js',
    'dev',
    '--port', hubPort,
    '--ip', '127.0.0.1',
    '--persist-to', '.wrangler/test/state',
    '--var', 'TEST_MODE:1',
    '--var', `LOBBY_ORIGIN:http://127.0.0.1:${lobbyPort}`,
    '--var', 'RECONNECT_TIMEOUT_MS:4000',
  ],
  { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' } },
)
for (const stream of [child.stdout, child.stderr]) {
  stream.on('data', (chunk) => {
    log.write(chunk)
    process.stdout.write(chunk)
  })
}
child.on('exit', (code) => process.exit(code ?? 1))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
