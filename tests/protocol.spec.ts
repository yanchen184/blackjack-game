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
  await hub.setPlayer('test-a', { name: 'test-a', balance })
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
  { id: 'RULE-14', name: '莊家明牌 A 且為 blackjack 時先看牌，玩家不能行動、輸一倍', cards: '7 7 A K', bet: 10, actions: [], outcome: 'lose', payout: -10, dealer: 21 },
  { id: 'RULE-15', name: '莊家明牌 10 點且為 blackjack 時先看牌，玩家輸一倍', cards: '10 8 K A', bet: 10, actions: [], outcome: 'lose', payout: -10, dealer: 21 },
  { id: 'RULE-16', name: '補到 21 點自動停牌', cards: '5 6 10 8 K', bet: 10, actions: ['HIT'], outcome: 'win', payout: 10, dealer: 18 },
  { id: 'RULE-17', name: '所有玩家都爆牌時莊家只翻牌不補牌', cards: '10 6 10 6 K 5', bet: 10, actions: ['HIT'], outcome: 'bust', payout: -10, dealer: 16 },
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

test('RULE-18 莊家先看牌成立時直接進莊家回合，玩家不能加倍或補牌', async () => {
  const player = await deal('5 6 A K')
  expect(player.messages.find((m) => m.type === 'CARDS_DEALT')?.room?.phase).toBe('dealer')
  player.send('DOUBLE')
  player.send('HIT')
  expect(errors(await player.flush())).toEqual(['Not in playing phase', 'Not in playing phase'])
  expect((await player.wait('GAME_RESULT')).results?.[0]).toMatchObject({ outcome: 'lose', payout: -10 })
})

test('RULE-19 莊家明牌 A 但沒有 blackjack 時照常行動', async () => {
  const player = await deal('10 9 A 7')
  expect(player.messages.find((m) => m.type === 'CARDS_DEALT')?.room?.phase).toBe('playing')
  player.send('STAND')
  expect((await player.wait('GAME_RESULT')).results?.[0]).toMatchObject({ outcome: 'win', payout: 10 })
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

// 分牌：第一手先補一張、第二手再補一張，之後依序補牌。
test('RULE-20 分牌後兩手各自行動與結算，分牌後可加倍', async () => {
  const player = await deal('8 8 10 7 3 10 K')
  player.send('SPLIT')
  const split = await player.wait('PLAYER_SPLIT')
  const me = split.room?.players[0]
  expect(me?.hand.map((c) => c.rank)).toEqual(['8', '3'])
  expect(me?.splitHand?.hand.map((c) => c.rank)).toEqual(['8', '10'])
  expect(me?.activeHand).toBe(0)

  player.send('DOUBLE')
  const doubled = await player.wait('PLAYER_DOUBLE')
  expect(doubled.room?.players[0].activeHand).toBe(1)
  player.send('STAND')

  const { results, room } = await player.wait('GAME_RESULT')
  expect(results?.[0]).toMatchObject({ outcome: 'win', bet: 30, payout: 30 })
  expect(results?.[0].hands).toEqual([
    { bet: 20, handValue: 21, payout: 20, outcome: 'win' },
    { bet: 10, handValue: 18, payout: 10, outcome: 'win' },
  ])
  expect(room?.players[0].balance).toBe(1030)
})

test('RULE-21 分 A 各補一張即停牌，分牌後兩張 21 只算 21 點、賠 1 倍', async () => {
  const player = await deal('A A 10 7 K 5')
  player.send('SPLIT')
  const { results, room } = await player.wait('GAME_RESULT')
  expect(results?.[0]).toMatchObject({ outcome: 'push', bet: 20, payout: 0 })
  expect(results?.[0].hands).toEqual([
    { bet: 10, handValue: 21, payout: 10, outcome: 'win' },
    { bet: 10, handValue: 16, payout: -10, outcome: 'lose' },
  ])
  expect(room?.dealer.handValue).toBe(17)
  expect(room?.players[0].balance).toBe(1000)
})

test('RULE-22 同為 10 點的不同牌可以分牌', async () => {
  const player = await deal('K 10 10 7 A 9')
  player.send('SPLIT')
  const split = await player.wait('PLAYER_SPLIT')
  // 第一手 K+A 補到 21 自動停牌，輪到第二手。
  expect(split.room?.players[0].activeHand).toBe(1)
  player.send('STAND')
  const { results } = await player.wait('GAME_RESULT')
  expect(results?.[0]).toMatchObject({ outcome: 'win', payout: 20 })
})

test('RULE-23 不是對子、已分過或餘額不足時不能分牌', async () => {
  const pair = await deal('8 9 10 7')
  pair.send('SPLIT')
  expect(errors(await pair.flush())).toEqual(['Can only split a pair'])
  await hub?.stop()

  const twice = await deal('8 8 10 7 8 2')
  twice.send('SPLIT')
  await twice.wait('PLAYER_SPLIT')
  twice.send('SPLIT')
  expect(errors(await twice.flush())).toEqual(['Already split'])
  await hub?.stop()

  const poor = await deal('8 8 10 7', 10, 15)
  poor.send('SPLIT')
  expect(errors(await poor.flush())).toEqual(['Insufficient balance to split'])
})

test('ROOM-01 只有房主能開始，下注須在限額與餘額內', async () => {
  hub = await startHub()
  await hub.setPlayer('test-a', { name: 'test-a', balance: 100 })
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

test('ROOM-04 結算畫面停留 8 秒後回到等待，可再開一局', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  expect((await player.wait('GAME_RESULT')).nextRoundInMs).toBe(8_000)
  const shownAt = Date.now()
  expect((await player.room('ROUND_RESET', 12_000)).phase).toBe('waiting')
  expect(Date.now() - shownAt).toBeGreaterThanOrEqual(7_500)
  player.send('START_BETTING')
  expect((await player.room('BETTING_STARTED')).roundNumber).toBe(2)
})

test('ACCT-01 新玩家得到 1000 元，無效 token 不能登入', async () => {
  hub = await startHub()
  expect((await login({ idToken: 'test-new' })).player).toMatchObject({ id: 'test-new', balance: 1000 })
  expect(await hub.player('test-new')).toMatchObject({ balance: 1000 })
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
  hub = await startHub('10 7 10 7 3 K')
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
  await new Promise((resolve) => setTimeout(resolve, 8_500))
  player.send('STAND')
  expect(await player.room('GAME_RESULT')).toMatchObject({ roundNumber: 2, players: [{ balance: 980 }] })
})

test('ROOM-07 莊家無牌可補時取消該局，Game Hub 繼續運作', async () => {
  hub = await startHub('10 8 10 6', { exact: true })
  const player = await Player.login('test-a')
  await createRoom(player)
  player.send('START_BETTING')
  await player.wait('BETTING_STARTED')
  player.send('PLACE_BET', { amount: 10 })
  await player.wait('CARDS_DEALT')
  player.send('STAND')
  const room = await player.room('ROUND_RESET')
  expect(room.phase).toBe('waiting')
  expect(room.players[0].balance).toBe(1000)
  expect(hub.log()).toContain('Deck is empty')
  player.send('START_BETTING')
  expect((await player.room('BETTING_STARTED')).phase).toBe('betting')
})

test('ROOM-13 斷線後在保留時間內重連，回到原牌局繼續', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  first.close()
  const lost = await second.wait('PLAYER_DISCONNECTED')
  expect(lost).toMatchObject({ playerId: 'test-a', timeoutMs: 4_000 })
  const reconnectMs = lost.room?.players.find((p) => p.id === 'test-a')?.reconnectMs ?? 0
  expect(reconnectMs).toBeGreaterThan(3_000)
  expect(reconnectMs).toBeLessThanOrEqual(4_000)
  const again = await Player.login('test-a')
  const seat = again.messages.find((m) => m.type === 'LOGGED_IN')?.room
  expect(seat).toMatchObject({ phase: 'playing', currentPlayerId: 'test-a' })
  expect(seat?.players.map((p) => p.id)).toEqual(['test-a', 'test-b'])
  const back = await second.wait('PLAYER_RECONNECTED')
  expect(back.playerId).toBe('test-a')
  expect(back.room?.players.find((p) => p.id === 'test-a')?.reconnectMs).toBeNull()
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
  const left = await second.wait('PLAYER_LEFT')
  expect(left).toMatchObject({ playerId: 'test-a', reason: 'timeout' })
  expect(left.room?.players.map((p) => p.id)).toEqual(['test-b'])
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
  expect(await hub.player('test-victim')).toMatchObject({ balance: 1000 })
  expect(await hub.player('test-attacker')).toMatchObject({ balance: 1010 })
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
  await expect.poll(() => hub!.log()).toContain('LOGIN')
  expect(hub.log()).not.toContain('test-a.secret')
})

test('ACCT-06 資料庫讀取失敗時不能登入，原餘額不變', async () => {
  hub = await startHub()
  await hub.setPlayer('test-a', { name: 'a', balance: 5000 })
  await hub.setStorageDown(true)
  expect((await login({ idToken: 'test-a' })).status).toBe(500)
  const player = await Player.connect('test-a')
  player.send('LOGIN', { idToken: 'test-a' })
  expect((await player.wait('ERROR')).message).toBe('Login failed')
  await hub.setStorageDown(false)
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

test('ROOM-16 牌局中離開即放棄本局下注，記一場輸', async () => {
  const [first, second] = await dealTable('10 6 10 7 10 9 K', ['test-a', 'test-b'])
  first.send('LEAVE_ROOM')
  await first.wait('LEFT_ROOM')
  expect(await hub?.player('test-a')).toMatchObject({ balance: 990, stats: { totalGames: 1, losses: 1 } })
  await createRoom(first)
  expect(first.messages.at(-1)?.room?.players[0].balance).toBe(990)
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
})

test('ROOM-21 分牌後離開，兩手下注都算放棄', async () => {
  const [first] = await dealTable('8 8 10 7 3 10 K', ['test-a'])
  first.send('SPLIT')
  await first.wait('PLAYER_SPLIT')
  first.send('LEAVE_ROOM')
  await first.wait('LEFT_ROOM')
  expect(await hub?.player('test-a')).toMatchObject({ balance: 980, stats: { totalGames: 1, losses: 1 } })
})

test('ROOM-17 莊家翻牌到結算之間不能加入，結果只含本局玩家', async () => {
  const player = await deal('10 8 10 9')
  const roomId = player.messages.find((m) => m.type === 'ROOM_CREATED')?.room?.id
  player.send('STAND')
  await player.wait('DEALER_TURN')
  const late = await Player.login('test-late')
  late.send('JOIN_ROOM', { roomId })
  expect(errors(await late.flush())).toEqual(['Game in progress'])
  const { results } = await player.wait('GAME_RESULT')
  expect(results?.map((r) => r.playerId)).toEqual(['test-a'])
})

test('ROOM-18 房間設定必須是合理的整數範圍', async () => {
  hub = await startHub()
  const player = await Player.login('test-a')
  for (const settings of [{ minBet: -100 }, { minBet: 0 }, { minBet: 1.5 }, { maxPlayers: 6 }, { minBet: 100, maxBet: 50 }, { numDecks: 9 }, { maxBet: '500' }]) {
    player.send('CREATE_ROOM', { settings })
  }
  expect(errors(await player.flush())).toEqual(Array(7).fill('Invalid room settings'))
  player.send('CREATE_ROOM', { settings: { minBet: 25, maxBet: 250, maxPlayers: 3, numDecks: 6 } })
  expect((await player.room('ROOM_CREATED')).settings).toEqual({ minBet: 25, maxBet: 250, maxPlayers: 3, numDecks: 6 })
})

test('ROOM-19 餘額不足最低注的玩家本局觀戰，其餘照常開局；可重領籌碼', async () => {
  hub = await startHub('10 8 10 9')
  await hub.setPlayer('test-a', { name: 'test-a', balance: 5 })
  const broke = await Player.login('test-a')
  const host = await Player.login('test-b')
  await join(broke, await createRoom(host))
  host.send('START_BETTING')
  const betting = await host.room('BETTING_STARTED')
  expect(betting.players.find((p) => p.id === 'test-a')?.status).toBe('waiting')
  host.send('PLACE_BET', { amount: 10 })
  const dealt = await host.room('CARDS_DEALT')
  expect(dealt.players.find((p) => p.id === 'test-a')?.hand).toEqual([])
  host.send('STAND')
  expect((await host.wait('GAME_RESULT')).results?.map((r) => r.playerId)).toEqual(['test-b'])

  host.send('REBUY')
  broke.send('REBUY')
  expect(errors(await host.flush())).toEqual(['Balance is enough to play'])
  expect((await broke.room('BALANCE_UPDATED')).players.find((p) => p.id === 'test-a')?.balance).toBe(1000)
  expect(await hub.player('test-a')).toMatchObject({ balance: 1000, stats: { rebuys: 1 } })
})

test('ROOM-20 全桌都付不起最低注時不能開始下注', async () => {
  hub = await startHub()
  await hub.setPlayer('test-a', { name: 'test-a', balance: 5 })
  const broke = await Player.login('test-a')
  await createRoom(broke)
  broke.send('START_BETTING')
  expect(errors(await broke.flush())).toEqual(['No player can cover the minimum bet'])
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
