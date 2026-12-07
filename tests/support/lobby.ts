import { randomUUID, webcrypto } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'

const { subtle } = webcrypto
const KID = 'test-lobby-key'
/** 前端的 VITE_LOBBY_ORIGIN 指向這個埠，見 playwright.config.ts。 */
export const LOBBY_PORT = Number(process.env.BLACKJACK_LOBBY_PORT ?? Number(process.env.BLACKJACK_HUB_PORT ?? 8791) + 1)

export interface TicketClaims {
  iss?: string
  sub?: string
  aud?: string | string[]
  jti?: string
  name?: string
  iat?: number
  exp?: number
}

/** 測試用的遊戲王大廳：只提供 JWKS，並能以同一把私鑰簽票。 */
export interface FakeLobby {
  origin: string
  /** 簽一張 ES256 票證；未給的欄位用給 21 點、五分鐘有效、jti 不重複的預設值。 */
  sign: (claims?: TicketClaims) => Promise<string>
  close: () => Promise<void>
}

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')

export async function startFakeLobby(): Promise<FakeLobby> {
  const { privateKey, publicKey } = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])
  const jwk = { ...(await subtle.exportKey('jwk', publicKey)), kid: KID, alg: 'ES256', use: 'sig' }

  const server: Server = createServer((req, res) => {
    if (req.url !== '/.well-known/jwks.json') {
      res.statusCode = 404
      res.end()
      return
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ keys: [jwk] }))
  })
  await new Promise<void>((resolve) => server.listen(LOBBY_PORT, '127.0.0.1', resolve))
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const sign = async (claims: TicketClaims = {}) => {
    const now = Math.floor(Date.now() / 1000)
    const payload = {
      iss: origin,
      sub: '0b6f1c2e-6a59-4c1e-9a43-5f0d6c7e8a91',
      aud: 'blackjack',
      jti: randomUUID(),
      name: '大廳測試玩家',
      iat: now,
      exp: now + 300,
      ...claims,
    }
    const input = `${encode({ alg: 'ES256', typ: 'JWT', kid: KID })}.${encode(payload)}`
    const signature = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(input))
    return `${input}.${Buffer.from(signature).toString('base64url')}`
  }

  const close = async () => {
    server.closeAllConnections()
    await new Promise((resolve) => server.close(resolve))
  }
  return { origin, sign, close }
}
