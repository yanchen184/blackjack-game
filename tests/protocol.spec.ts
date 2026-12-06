import { expect, test } from '@playwright/test'
import { HUB_PORT, Player, startHub, type Hub, type Message } from './support/hub'

let hub: Hub | undefined

test.afterEach(async () => {
  await hub?.stop()
  hub = undefined
})

async function createRoom(player: Player): Promise<string> {
  player.send('CREATE_ROOM')
  return (await player.room('ROOM_CREATED')).id
}

async function join(player: Player, roomId: string): Promise<void> {
  player.send('JOIN_ROOM', { roomId })
  await player.wait('ROOM_JOINED')
}

/** 單人開桌並下注，回到已發牌的狀態。 */
async function deal(cards: string, bet = 10, balance = 1000): Promise<Player> {
  hub = await startHub(cards)
  hub.db.set('blackjack-players/test-a', { name: 'test-a', balance })
  const player = await Player.login('test-a')
  await createRoom(player)
  player.send('START_BETTING')
  await player.wait('BETTING_STARTED')
  player.send('PLACE_BET', { amount: bet })
  await player.wait('CARDS_DEALT')
  return player
}

/** 多人同桌，各下注 10 並發牌；輪到第一位。 */
async function dealTable(cards: string, ids: string[]): Promise<Player[]> {
  hub = await startHub(cards)
  const players: Player[] = []
  for (const id of ids) players.push(await Player.login(id))
  const roomId = await createRoom(players[0])
  for (const player of players.slice(1)) await join(player, roomId)
  players[0].send('START_BETTING')
  for (const player of players) {
    await player.wait('BETTING_STARTED')
    player.send('PLACE_BET', { amount: 10 })
  }
  for (const player of players) await player.wait('CARDS_DEALT')
  return players
}

const errors = (messages: Message[]) => messages.filter((m) => m.type === 'ERROR').map((m) => m.message)

async function login(body: object): Promise<{ status: number; player?: Record<string, unknown> }> {
  const response = await fetch(`http://127.0.0.1:${HUB_PORT}/api/blackjack/login`, {
    method: 'POST',
    body: JSON.stringify(body),
  })
  return { status: response.status, ...(await response.json()) }
}

// 牌序：玩家兩張、莊家兩張、之後依序補牌。
const ROUNDS = [
  { id: 'RULE-01', name: '前兩張 21 點賠 1.5 倍並捨去小數', cards: 'A K 10 9', bet: 25, actions: [], outcome: 'blackjack', payout: 37, dealer: 19 },
  { id: 'RULE-02', name: '雙方都是 blackjack 為平手', cards: 'A K A Q', bet: 10, actions: [], outcome: 'push', payout: 0, dealer: 21 },
  { id: 'RULE-03', name: '點數較高者勝', cards: 'K Q 10 9', bet: 10, actions: ['STAND'], outcome: 'win', payout: 10, dealer: 19 },
  { id: 'RULE-04', name: '點數較低者輸', cards: '10 8 10 9', bet: 10, actions: ['STAND'], outcome: 'lose', payout: -10, dealer: 19 },
  { id: 'RULE-05', name: '同點平手', cards: '10 9 K 9', bet: 10, actions: ['STAND'], outcome: 'push', payout: 0, dealer: 19 },
  { id: 'RULE-06', name: '莊家軟 17 停牌', cards: '10 8 A 6 4', bet: 10, actions: ['STAND'], outcome: 'win', payout: 10, dealer: 17 },
  { id: 'RULE-07', name: '莊家 16 點補牌', cards: '10 8 10 6 5', bet: 10, actions: ['STAND'], outcome: 'lose', payout: -10, dealer: 21 },
  { id: 'RULE-08', name: '莊家爆牌時玩家勝', cards: '10 2 10 6 K', bet: 10, actions: ['STAND'], outcome: 'win', payout: 10, dealer: 26 },
  { id: 'RULE-09', name: '玩家爆牌即輸', cards: '10 6 10 7 K', bet: 10, actions: ['HIT'], outcome: 'bust', payout: -10, dealer: 17 },
  { id: 'RULE-10', name: 'A 超過 21 點時改算 1', cards: 'A 5 10 7 K 4', bet: 10, actions: ['HIT', 'HIT', 'STAND'], outcome: 'win', payout: 10, dealer: 17 },
  { id: 'RULE-11', name: '加倍後補一張並以兩倍注結算', cards: '5 6 10 8 K', bet: 10, actions: ['DOUBLE'], outcome: 'win', payout: 20, dealer: 18 },
  { id: 'GAP-01', name: '莊家 blackjack 與玩家三張 21 點算平手', cards: '7 7 A K 7', bet: 10, actions: ['HIT', 'STAND'], outcome: 'push', payout: 0, dealer: 21 },
]

for (const round of ROUNDS) {
  test(`${round.id} ${round.name}`, async () => {
    const player = await deal(round.cards, round.bet)
    for (const action of round.actions) player.send(action)
    const { results, room } = await player.wait('GAME_RESULT')
    expect(results?.[0]).toMatchObject({ outcome: round.outcome, payout: round.payout })
    expect(room?.dealer.handValue).toBe(round.dealer)
    expect(room?.players[0].balance).toBe(1000 + round.payout)
  })
}

test('RULE-12 莊家翻牌前，任何訊息都不含第二張牌', async () => {
  const player = await deal('10 8 9 7')
  player.send('STAND')
  await player.wait('PLAYER_STAND')
  const dealt = player.messages.flatMap((m) => (m.room && m.room.dealer.hand.length > 0 ? [m.room.dealer] : []))
  expect(dealt.length).toBeGreaterThan(0)
  for (const dealer of dealt) {
    expect(dealer.hand[1]).toEqual({ hidden: true })
    expect(dealer.handValue).toBe(9)
  }
})

test('RULE-13 補牌後或餘額不足時不能加倍', async () => {
  const player = await deal('2 3 10 8 2')
  player.send('HIT')
  player.send('DOUBLE')
  expect(errors(await player.flush())).toEqual(['Can only double on first two cards'])
  await hub?.stop()

  const poor = await deal('2 3 10 8 2', 10, 15)
  poor.send('DOUBLE')
  expect(errors(await poor.flush())).toEqual(['Insufficient balance to double'])
})

test('ROOM-01 只有房主能開始，下注須在限額與餘額內', async () => {
  hub = await startHub()
  hub.db.set('blackjack-players/test-a', { name: 'test-a', balance: 100 })
  const host = await Player.login('test-a')
  const guest = await Player.login('test-b')
  await join(guest, await createRoom(host))
  guest.send('START_BETTING')
  expect(errors(await guest.flush())).toEqual(['Only host can start'])
  host.send('START_BETTING')
  for (const amount of [9, 501, 101]) host.send('PLACE_BET', { amount })
  expect(errors(await host.flush())).toEqual([
    'Bet must be between 10 and 500',
    'Bet must be between 10 and 500',
    'Insufficient balance',
  ])
})

test('ROOM-02 全員下注才發牌，依序輪流，牌局中不能加入', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  const late = await Player.login('test-c')
  late.send('JOIN_ROOM', { roomId: first.messages.find((m) => m.type === 'ROOM_CREATED')?.room?.id })
  expect(errors(await late.flush())).toEqual(['Game in progress'])
  second.send('STAND')
  expect(errors(await second.flush())).toEqual(['Not your turn'])
  first.send('STAND')
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
})

test('ROOM-03 第六人不能加入', async () => {
  hub = await startHub()
  const host = await Player.login('test-0')
  const roomId = await createRoom(host)
  for (const id of ['1', '2', '3', '4']) await join(await Player.login(`test-${id}`), roomId)
  const sixth = await Player.login('test-5')
  sixth.send('JOIN_ROOM', { roomId })
  expect(errors(await sixth.flush())).toEqual(['Room is full'])
})

test('ROOM-04 結算 5 秒後回到等待，可再開一局', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  await player.wait('GAME_RESULT')
  expect((await player.room('ROUND_RESET')).phase).toBe('waiting')
  player.send('START_BETTING')
  expect((await player.room('BETTING_STARTED')).roundNumber).toBe(2)
})

test('ACCT-01 新玩家得到 1000 元，無效 token 不能登入', async () => {
  hub = await startHub()
  expect((await login({ idToken: 'test-new' })).player).toMatchObject({ id: 'test-new', balance: 1000 })
  expect(hub.db.get('blackjack-players/test-new')).toMatchObject({ balance: 1000 })
  expect((await login({ idToken: 'bad' })).status).toBe(500)
})

test('ACCT-02 結算後的餘額與戰績會儲存並讀回', async () => {
  hub = await startHub('K Q 10 9')
  await login({ idToken: 'test-a' })
  const player = await Player.login('test-a')
  await createRoom(player)
  player.send('START_BETTING')
  player.send('PLACE_BET', { amount: 10 })
  player.send('STAND')
  await player.wait('GAME_RESULT')
  expect((await login({ idToken: 'test-a' })).player).toMatchObject({
    balance: 1010,
    stats: { totalGames: 1, wins: 1, losses: 0, pushes: 0 },
  })
})

test('ACCT-07 平手、勝、爆牌與 blackjack 各自計入戰績', async () => {
  hub = await startHub('10 7 10 7 4 K')
  const player = await Player.login('test-a')
  await createRoom(player)
  for (const actions of [['STAND'], ['HIT', 'STAND'], ['HIT', 'HIT']]) {
    player.send('START_BETTING')
    await player.wait('BETTING_STARTED')
    player.send('PLACE_BET', { amount: 10 })
    for (const action of actions) player.send(action)
    await player.wait('GAME_RESULT')
  }
  expect((await login({ idToken: 'test-a' })).player?.stats).toMatchObject({
    totalGames: 3, wins: 1, losses: 1, pushes: 1, blackjacks: 0, biggestWin: 10,
  })
  await hub.stop()

  const lucky = await deal('A K 10 9')
  await lucky.wait('GAME_RESULT')
  expect((await login({ idToken: 'test-a' })).player?.stats).toMatchObject({
    totalGames: 1, wins: 1, blackjacks: 1, biggestWin: 15,
  })
})

test('ROOM-05 莊家回合到結算前不能開下一局，原局照常結算', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  player.send('START_BETTING')
  expect(errors(await player.flush())).toEqual(['Round in progress'])
  await player.wait('DEALER_TURN')
  player.send('START_BETTING')
  expect(errors(await player.flush())).toEqual(['Round in progress'])
  expect((await player.room('GAME_RESULT')).players[0].balance).toBe(990)
})

test('ROOM-06 結算後馬上開新局，新局可以打完', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  await player.wait('GAME_RESULT')
  player.send('START_BETTING')
  player.send('PLACE_BET', { amount: 10 })
  await player.wait('CARDS_DEALT')
  await new Promise((resolve) => setTimeout(resolve, 5_500))
  player.send('STAND')
  expect(await player.room('GAME_RESULT')).toMatchObject({ roundNumber: 2, players: [{ balance: 980 }] })
})

test('ROOM-07 莊家無牌可補時取消該局，Game Hub 繼續運作', async () => {
  const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
  const playerCards = ranks.flatMap((rank) => Array(rank === '2' || rank === '3' ? 3 : 4).fill(rank))
  hub = await startHub([...playerCards, '2', '3'].join(' '))
  const host = await Player.login('test-0')
  host.send('CREATE_ROOM', { settings: { maxPlayers: 25, numDecks: 1 } })
  const roomId = (await host.room('ROOM_CREATED')).id
  const players = [host]
  for (let i = 1; i < 25; i++) {
    const player = await Player.login(`test-${i}`)
    await join(player, roomId)
    players.push(player)
  }
  host.send('START_BETTING')
  await host.wait('BETTING_STARTED')
  for (const player of players) {
    player.send('PLACE_BET', { amount: 10 })
    await player.flush()
  }
  for (const player of players) {
    player.send('STAND')
    await player.flush()
  }
  const room = await host.room('ROUND_RESET')
  expect(room.phase).toBe('waiting')
  expect(room.players.map((player) => player.balance)).toEqual(Array(25).fill(1000))
})

test('ROOM-13 斷線後在保留時間內重連，回到原牌局繼續', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  first.close()
  expect((await second.wait('PLAYER_DISCONNECTED')).playerId).toBe('test-a')
  const again = await Player.login('test-a')
  const seat = again.messages.find((m) => m.type === 'LOGGED_IN')?.room
  expect(seat).toMatchObject({ phase: 'playing', currentPlayerId: 'test-a' })
  expect(seat?.players.map((p) => p.id)).toEqual(['test-a', 'test-b'])
  expect((await second.wait('PLAYER_RECONNECTED')).playerId).toBe('test-a')
  again.send('STAND')
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
  second.send('STAND')
  const room = await again.room('GAME_RESULT')
  expect(room.players.map((p) => p.id)).toEqual(['test-a', 'test-b'])
  expect(second.messages.some((m) => m.type === 'PLAYER_LEFT')).toBe(false)
})

test('ROOM-14 斷線超過保留時間即移出房間，輪次交給下一位', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  first.close()
  await second.wait('PLAYER_DISCONNECTED')
  expect((await second.room('PLAYER_LEFT')).players.map((p) => p.id)).toEqual(['test-b'])
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
  const again = await Player.login('test-a')
  expect(again.messages.find((m) => m.type === 'LOGGED_IN')?.room).toBeNull()
  again.send('HIT')
  expect(errors(await again.flush())).toEqual(['Not in a room'])
})

test('ACCT-08 同帳號再次登入時接手原座位，關閉舊連線不影響新連線', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  const again = await Player.login('test-a')
  const seat = again.messages.find((m) => m.type === 'LOGGED_IN')?.room
  expect(seat?.players.map((p) => p.id)).toEqual(['test-a', 'test-b'])
  first.close()
  again.send('STAND')
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
  second.send('STAND')
  const room = await again.room('GAME_RESULT')
  expect(room.players.map((p) => p.id)).toEqual(['test-a', 'test-b'])
})

test('ACCT-03 以 token 決定身分與餘額，不採用客戶端送的玩家 ID 與餘額', async () => {
  hub = await startHub('K Q 10 9')
  await login({ idToken: 'test-victim' })
  const attacker = await Player.login('test-attacker', { playerId: 'test-victim', playerName: 'x', balance: 500_000 })
  await createRoom(attacker)
  attacker.send('START_BETTING')
  attacker.send('PLACE_BET', { amount: 10 })
  attacker.send('STAND')
  await attacker.wait('GAME_RESULT')
  expect(hub.db.get('blackjack-players/test-victim')).toMatchObject({ balance: 1000 })
  expect(hub.db.get('blackjack-players/test-attacker')).toMatchObject({ balance: 1010 })
})

test('ACCT-04 沒有有效 token 不能進入遊戲', async () => {
  hub = await startHub()
  const player = await Player.connect('test-a')
  for (const data of [{ playerId: 'test-a', playerName: 'a', balance: 1000 }, { idToken: 'bad' }]) {
    player.send('LOGIN', data)
    expect((await player.wait('ERROR')).message).toBe('Login failed')
  }
  player.send('CREATE_ROOM')
  expect((await player.wait('ERROR')).message).toBe('Please login first')
})

test('ACCT-05 登入 token 不寫進 log', async () => {
  hub = await startHub()
  await Player.login('test-a')
  expect(hub.log()).toContain('LOGIN')
  expect(hub.log()).not.toContain('test-a.secret')
})

test('ACCT-06 資料庫讀取失敗時不能登入，原餘額不變', async () => {
  hub = await startHub()
  hub.db.set('blackjack-players/test-a', { name: 'a', balance: 5000 })
  hub.database.down = true
  expect((await login({ idToken: 'test-a' })).status).toBe(500)
  const player = await Player.connect('test-a')
  player.send('LOGIN', { idToken: 'test-a' })
  expect((await player.wait('ERROR')).message).toBe('Login failed')
  hub.database.down = false
  expect((await login({ idToken: 'test-a' })).player).toMatchObject({ balance: 5000 })
})

test('ROOM-08 下注金額必須是整數', async () => {
  hub = await startHub()
  const player = await Player.login('test-a')
  await createRoom(player)
  player.send('START_BETTING')
  for (const amount of ['100', 10.5, null]) player.send('PLACE_BET', { amount })
  expect(errors(await player.flush())).toEqual(Array(3).fill('Bet must be a whole number'))
})

test('GAP-09 牌局中離開不會輸掉下注', async () => {
  const [first] = await dealTable('10 6 10 7 10 9 K', ['test-a', 'test-b'])
  first.send('LEAVE_ROOM')
  await first.wait('LEFT_ROOM')
  await createRoom(first)
  expect(first.messages.at(-1)?.room?.players[0].balance).toBe(1000)
})

test('ROOM-09 已停牌的玩家離開，輪次留在目前的玩家', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 6 10 9', ['test-a', 'test-b', 'test-c'])
  first.send('STAND')
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
  first.send('LEAVE_ROOM')
  expect((await second.room('PLAYER_LEFT')).currentPlayerId).toBe('test-b')
  second.send('HIT')
  expect(errors(await second.flush())).toEqual([])
})

test('ROOM-10 輪到的玩家離開，輪次交給下一位；沒人可行動時由莊家結算', async () => {
  const [first, second, third] = await dealTable('10 8 10 7 10 6 10 9', ['test-a', 'test-b', 'test-c'])
  first.send('STAND')
  await second.wait('YOUR_TURN')
  second.send('LEAVE_ROOM')
  expect((await third.room('YOUR_TURN')).currentPlayerId).toBe('test-c')
  third.send('LEAVE_ROOM')
  await first.wait('DEALER_TURN')
  const room = await first.room('GAME_RESULT')
  expect(room.players.map((p) => [p.id, p.balance])).toEqual([['test-a', 990]])
})

test('ROOM-11 下注中有人離開，其餘都已下注時直接發牌', async () => {
  hub = await startHub('10 8 10 9')
  const first = await Player.login('test-a')
  const second = await Player.login('test-b')
  await join(second, await createRoom(first))
  first.send('START_BETTING')
  await first.wait('BETTING_STARTED')
  first.send('PLACE_BET', { amount: 10 })
  await first.wait('BET_PLACED')
  second.send('LEAVE_ROOM')
  expect((await first.room('CARDS_DEALT')).players.map((p) => p.id)).toEqual(['test-a'])
})

test('ROOM-12 已在房內時不能再建立或加入房間', async () => {
  hub = await startHub()
  const player = await Player.login('test-a')
  const roomId = await createRoom(player)
  player.send('JOIN_ROOM', { roomId })
  player.send('CREATE_ROOM')
  expect(errors(await player.flush())).toEqual(['Already in a room', 'Already in a room'])
})

test('ROOM-15 下注與玩家回合中不能重開，原局照常結算', async () => {
  hub = await startHub('10 6 10 9')
  const player = await Player.login('test-a')
  await createRoom(player)
  player.send('START_BETTING')
  await player.wait('BETTING_STARTED')
  player.send('START_BETTING')
  expect(errors(await player.flush())).toEqual(['Round in progress'])
  player.send('PLACE_BET', { amount: 10 })
  await player.wait('CARDS_DEALT')
  player.send('START_BETTING')
  expect(errors(await player.flush())).toEqual(['Round in progress'])
  player.send('STAND')
  const { results, room } = await player.wait('GAME_RESULT')
  expect(results?.[0]).toMatchObject({ outcome: 'lose' })
  expect(room).toMatchObject({ roundNumber: 1 })
})
