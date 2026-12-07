import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { GameResult, RoomState } from '../../src/types'
import { startFakeLobby, type FakeLobby } from './lobby'

export const HUB_PORT = Number(process.env.BLACKJACK_HUB_PORT ?? 8791)
/** 測試用的斷線保留時間（正式環境為 30 秒）。 */
export const RECONNECT_TIMEOUT_MS = 4000

type Json = Record<string, unknown>

export interface Message {
  type: string
  code?: string
  message?: string
  playerId?: string
  room?: RoomState
  results?: GameResult[]
}

export interface Hub {
  db: Map<string, Json>
  /** 測試用大廳，Hub 以它的 origin 當 LOBBY_ORIGIN。 */
  lobby: FakeLobby
  /** 設為 true 時，資料庫對所有請求回 503。 */
  database: { down: boolean }
  exited: () => boolean
  log: () => string
  stop: () => Promise<void>
}

async function startDatabase(db: Map<string, Json>, state: Hub['database']): Promise<Server> {
  const server = createServer(async (req, res) => {
    const key = (req.url ?? '').slice(1).replace(/\.json$/, '')
    let body = ''
    for await (const chunk of req) body += chunk
    if (state.down) {
      res.statusCode = 503
      res.end()
      return
    }
    if (req.method === 'PUT') db.set(key, JSON.parse(body))
    if (req.method === 'PATCH') db.set(key, { ...db.get(key), ...JSON.parse(body) })
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify(db.get(key) ?? null))
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  return server
}

async function waitUntilReady(child: ChildProcess, log: () => string): Promise<void> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    if (child.exitCode !== null) break
    if (log().includes('Status: Running')) return
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  throw new Error(`Game Hub 沒有啟動：\n${log()}`)
}

/** cards 是固定牌序，以空白分隔；依玩家兩張、莊家兩張、補牌的順序發出。 */
export async function startHub(cards = ''): Promise<Hub> {
  const cwd = process.env.BLACKJACK_SERVER_DIR
  if (!cwd || !existsSync(path.join(cwd, 'games/blackjack/room.js'))) {
    throw new Error('請把 BLACKJACK_SERVER_DIR 設為 love-letter-server 的路徑')
  }

  const db = new Map<string, Json>()
  const state = { down: false }
  const database = await startDatabase(db, state)
  const lobby = await startFakeLobby()
  const preload = path.join(path.dirname(fileURLToPath(import.meta.url)), 'hub-preload.cjs')
  let output = ''
  const child = spawn(process.execPath, ['-r', preload, 'server.js'], {
    cwd,
    env: {
      ...process.env,
      PORT: String(HUB_PORT),
      FIREBASE_DATABASE_URL: `http://127.0.0.1:${(database.address() as AddressInfo).port}`,
      BLACKJACK_TEST_CARDS: cards,
      RECONNECT_TIMEOUT_MS: String(RECONNECT_TIMEOUT_MS),
      LOBBY_ORIGIN: lobby.origin,
    },
  })
  child.stdout.on('data', (chunk) => (output += chunk))
  child.stderr.on('data', (chunk) => (output += chunk))

  const stop = async () => {
    if (child.exitCode === null) {
      const exit = new Promise((resolve) => child.once('exit', resolve))
      child.kill()
      await exit
    }
    database.closeAllConnections()
    await new Promise((resolve) => database.close(resolve))
    await lobby.close()
  }

  try {
    await waitUntilReady(child, () => output)
  } catch (error) {
    await stop()
    throw error
  }
  return { db, lobby, database: state, exited: () => child.exitCode !== null, log: () => output, stop }
}

export class Player {
  readonly messages: Message[] = []
  readonly id: string
  private readonly socket: WebSocket
  private next = 0

  private constructor(id: string, socket: WebSocket) {
    this.id = id
    this.socket = socket
    socket.addEventListener('message', (event) => this.messages.push(JSON.parse(String(event.data))))
  }

  static async connect(id: string): Promise<Player> {
    const socket = new WebSocket(`ws://127.0.0.1:${HUB_PORT}/ws/blackjack`)
    const player = new Player(id, socket)
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve)
      socket.addEventListener('error', reject)
    })
    return player
  }

  static async login(id: string, extra: Json = {}): Promise<Player> {
    const player = await Player.connect(id)
    player.send('LOGIN', { idToken: `${id}.secret`, ...extra })
    await player.wait('LOGGED_IN')
    return player
  }

  /** 以大廳票證登入；id 只用於錯誤訊息。 */
  static async loginWithTicket(id: string, ticket: string): Promise<Player> {
    const player = await Player.connect(id)
    player.send('LOGIN', { lobbyTicket: ticket })
    await player.wait('LOGGED_IN')
    return player
  }

  send(type: string, data?: Json): void {
    this.socket.send(JSON.stringify({ type, data }))
  }

  /** 從上次等到的訊息之後開始找，等到指定類型為止。 */
  async wait(type: string, timeout = 8_000): Promise<Message> {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      const index = this.messages.findIndex((message, i) => i >= this.next && message.type === type)
      if (index >= 0) {
        this.next = index + 1
        return this.messages[index]
      }
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    const rest = this.messages.slice(this.next).map((message) => message.type)
    throw new Error(`${this.id} 沒等到 ${type}，之後收到：${rest.join(', ') || '無'}`)
  }

  async room(type: string): Promise<RoomState> {
    const { room } = await this.wait(type)
    if (!room) throw new Error(`${type} 沒有 room`)
    return room
  }

  /** 送 PING 並等 PONG，確認先前送出的訊息都已處理，回傳期間收到的訊息。 */
  async flush(): Promise<Message[]> {
    const from = this.next
    this.send('PING')
    await this.wait('PONG')
    return this.messages.slice(from, this.next - 1)
  }

  close(): void {
    this.socket.close()
  }
}
