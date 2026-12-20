import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import type { GameResult, RoomState } from '../../src/types'
import { startFakeLobby, type FakeLobby } from './lobby'

export const HUB_PORT = Number(process.env.BLACKJACK_HUB_PORT ?? 8791)
/** 測試用的斷線保留時間（正式環境為 30 秒），見 worker-server.mjs。 */
export const RECONNECT_TIMEOUT_MS = 4000

const HUB_URL = `http://127.0.0.1:${HUB_PORT}`
const WORKER_LOG = path.resolve(process.env.WORKER_LOG ?? '.wrangler/test/worker.log')

type Json = Record<string, unknown>

export interface Message {
  type: string
  code?: string
  message?: string
  playerId?: string
  room?: RoomState
  results?: GameResult[]
  nextRoundInMs?: number
  timeoutMs?: number
  reason?: string
  playerName?: string
}

/** 儲存在 Worker 的玩家紀錄（欄位見 worker/players.js）。 */
export type PlayerRecord = Json & { name?: string; balance?: number; stats?: Json }

export interface Hub {
  /** 測試用大廳，Worker 以它的 origin 當 LOBBY_ORIGIN。 */
  lobby: FakeLobby
  player: (id: string) => Promise<PlayerRecord | undefined>
  players: () => Promise<Record<string, PlayerRecord>>
  setPlayer: (id: string, record: PlayerRecord) => Promise<void>
  /** 設為 true 時，玩家資料的讀寫都失敗。 */
  setStorageDown: (down: boolean) => Promise<void>
  /** 本次 startHub 之後 Worker 印出的 log。 */
  log: () => string
  /** 清空 Hub 的連線、房間與儲存資料，大廳保持不變。 */
  restart: () => Promise<void>
  stop: () => Promise<void>
}

async function call(pathname: string, body?: Json): Promise<Json> {
  const response = await fetch(`${HUB_URL}${pathname}`, body ? { method: 'POST', body: JSON.stringify(body) } : {})
  if (!response.ok) throw new Error(`${pathname} 回 ${response.status}`)
  return (await response.json()) as Json
}

/**
 * 清空 Worker 的房間、連線與儲存資料，並啟動測試用大廳。
 * cards 是固定牌序，以空白分隔；依玩家兩張、莊家兩張、補牌的順序發出。
 * exact 為 true 時牌堆只有 cards 這幾張。
 */
export async function startHub(cards = '', { exact = false } = {}): Promise<Hub> {
  const lobby = await startFakeLobby()
  try {
    await call('/__test/reset', { cards, exact })
  } catch (error) {
    await lobby.close()
    throw error
  }
  const logStart = statSync(WORKER_LOG).size
  const players = async () => (await call('/__test/players')).players as Record<string, PlayerRecord>

  return {
    lobby,
    players,
    player: async (id) => (await players())[id],
    setPlayer: async (id, record) => {
      await call('/__test/players', { id, record })
    },
    setStorageDown: async (down) => {
      await call('/__test/storage', { down })
    },
    log: () => readFileSync(WORKER_LOG).subarray(logStart).toString('utf8'),
    restart: async () => {
      await call('/__test/reset', { cards: '' })
    },
    stop: async () => {
      await call('/__test/reset', { cards: '' })
      await lobby.close()
    },
  }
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

  async room(type: string, timeout?: number): Promise<RoomState> {
    const { room } = await this.wait(type, timeout)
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
