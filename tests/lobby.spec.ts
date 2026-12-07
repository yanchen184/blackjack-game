import { expect, test } from '@playwright/test'
import { HUB_PORT, Player, startHub, type Hub } from './support/hub'

let hub: Hub | undefined

test.afterEach(async () => {
  await hub?.stop()
  hub = undefined
})

const SUB = '0b6f1c2e-6a59-4c1e-9a43-5f0d6c7e8a91'
const LOBBY_ID = `lobby-${SUB}`

async function restLogin(body: object): Promise<{ status: number; player?: Record<string, unknown>; error?: string }> {
  const response = await fetch(`http://127.0.0.1:${HUB_PORT}/api/blackjack/login`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  return { status: response.status, ...(await response.json()) }
}

/** 改 payload 但沿用原簽章。 */
function tamper(ticket: string, claims: object): string {
  const [head, body, signature] = ticket.split('.')
  const payload = { ...JSON.parse(Buffer.from(body, 'base64url').toString()), ...claims }
  return `${head}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${signature}`
}

test('SSO-01 大廳票證登入：帳號 ID 由伺服器從票證取得，新帳號 1000 元', async () => {
  hub = await startHub()
  const player = await Player.loginWithTicket('lobby', await hub.lobby.sign())
  expect(player.messages.find((m) => m.type === 'LOGGED_IN')?.playerId).toBe(LOBBY_ID)
  expect(hub.db.get(`blackjack-players/${LOBBY_ID}`)).toMatchObject({ name: '大廳測試玩家', balance: 1000 })
})

test('SSO-02 REST 登入接受大廳票證，錯票回 401', async () => {
  hub = await startHub()
  expect(await restLogin({ lobbyTicket: await hub.lobby.sign() })).toMatchObject({
    status: 200,
    player: { id: LOBBY_ID, balance: 1000 },
  })
  expect(await restLogin({ lobbyTicket: 'not-a-ticket' })).toEqual({ status: 401, error: '票證格式錯誤' })
})

test('SSO-03 錯票不能登入，回 LOBBY_TICKET_INVALID 並寫明原因', async () => {
  hub = await startHub()
  const now = Math.floor(Date.now() / 1000)
  const cases: [string, string][] = [
    [tamper(await hub.lobby.sign(), { sub: 'someone-else' }), '票證簽章無效'],
    [await hub.lobby.sign({ iat: now - 900, exp: now - 600 }), '票證已過期'],
    [await hub.lobby.sign({ aud: 'memory' }), '票證不是給這款遊戲的'],
    [await hub.lobby.sign({ iss: 'https://evil.example' }), '票證簽發者不符'],
    [await hub.lobby.sign({ sub: '../blackjack-players/test-a' }), '票證帳號格式不符'],
    ['not-a-ticket', '票證格式錯誤'],
  ]
  const player = await Player.connect('lobby')
  for (const [ticket, message] of cases) {
    player.send('LOGIN', { lobbyTicket: ticket })
    expect(await player.wait('ERROR')).toMatchObject({ code: 'LOBBY_TICKET_INVALID', message })
  }
  player.send('CREATE_ROOM')
  expect((await player.wait('ERROR')).message).toBe('Please login first')
  expect([...hub.db.keys()].filter((key) => key.startsWith('blackjack-players/'))).toEqual([])
})

test('SSO-04 大廳玩家與 Google 玩家同桌打完一局，餘額與戰績寫回各自帳號', async () => {
  hub = await startHub('K Q 10 7 10 9')
  const lobbyPlayer = await Player.loginWithTicket('lobby', await hub.lobby.sign())
  const google = await Player.login('test-b')
  lobbyPlayer.send('CREATE_ROOM')
  const roomId = (await lobbyPlayer.room('ROOM_CREATED')).id
  google.send('JOIN_ROOM', { roomId })
  await google.wait('ROOM_JOINED')
  lobbyPlayer.send('START_BETTING')
  for (const player of [lobbyPlayer, google]) {
    await player.wait('BETTING_STARTED')
    player.send('PLACE_BET', { amount: 10 })
  }
  for (const player of [lobbyPlayer, google]) await player.wait('CARDS_DEALT')
  lobbyPlayer.send('STAND')
  await google.wait('YOUR_TURN')
  google.send('STAND')
  const room = await lobbyPlayer.room('GAME_RESULT')
  expect(room.players.map((p) => [p.id, p.balance])).toEqual([
    [LOBBY_ID, 1010],
    ['test-b', 990],
  ])
  await expect.poll(() => hub?.db.get(`blackjack-players/${LOBBY_ID}`)).toMatchObject({ balance: 1010, stats: { wins: 1, totalGames: 1 } })
  await expect.poll(() => hub?.db.get('blackjack-players/test-b')).toMatchObject({ balance: 990, stats: { losses: 1 } })
})

test('SSO-05 大廳票證不寫進 log', async () => {
  hub = await startHub()
  const ticket = await hub.lobby.sign()
  await Player.loginWithTicket('lobby', ticket)
  await restLogin({ lobbyTicket: ticket })
  expect(hub.log()).toContain('LOGIN')
  for (const part of ticket.split('.')) expect(hub.log()).not.toContain(part)
})

test('SSO-06 同一張票證只能登入一次，沒有 jti 的票證也一樣', async () => {
  hub = await startHub()
  const ticket = await hub.lobby.sign()
  expect(await restLogin({ lobbyTicket: ticket })).toMatchObject({ status: 200, player: { id: LOBBY_ID } })
  expect(await restLogin({ lobbyTicket: ticket })).toEqual({ status: 401, error: '票證已使用過' })

  const player = await Player.connect('lobby')
  player.send('LOGIN', { lobbyTicket: ticket })
  expect(await player.wait('ERROR')).toMatchObject({ code: 'LOBBY_TICKET_INVALID', message: '票證已使用過' })

  const withoutJti = await hub.lobby.sign({ jti: undefined })
  player.send('LOGIN', { lobbyTicket: withoutJti })
  await player.wait('LOGGED_IN')
  expect(await restLogin({ lobbyTicket: withoutJti })).toEqual({ status: 401, error: '票證已使用過' })

  expect(await restLogin({ lobbyTicket: await hub.lobby.sign() })).toMatchObject({ status: 200 })
})
