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
async function deal(cards: string, bet: unknown = 10, balance = 1000): Promise<Player> {
  hub = await startHub(cards)
  const player = await Player.login('test-a', balance)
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
  const host = await Player.login('test-a', 100)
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

test('ACCT-02 GAP-02 結算後的餘額會儲存並讀回，但勝場沒有增加', async () => {
  hub = await startHub('K Q 10 9')
  await login({ idToken: 'test-a' })
  const player = await Player.login('test-a')
  await createRoom(player)
  player.send('START_BETTING')
  player.send('PLACE_BET', { amount: 10 })
  player.send('STAND')
  await player.wait('GAME_RESULT')
  expect((await login({ idToken: 'test-a' })).player).toMatchObject({ balance: 1010 })
  expect(hub.db.get('blackjack-players/test-a')?.stats).toMatchObject({ totalGames: 1, wins: 0 })
})

test('GAP-03 結算前按下一局，整個 Game Hub 停止', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  await player.wait('DEALER_TURN')
  player.send('START_BETTING')
  await expect.poll(() => hub?.exited()).toBe(true)
  expect(hub?.log()).toContain('Not in result phase')
})

test('GAP-04 莊家翻牌前送出開始下注，整個 Game Hub 停止', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  player.send('START_BETTING')
  await expect.poll(() => hub?.exited()).toBe(true)
  expect(hub?.log()).toContain('Not in dealer phase')
})

test('GAP-05 結算後 5 秒內開新局，新局會被清掉', async () => {
  const player = await deal('10 8 10 9')
  player.send('STAND')
  await player.wait('GAME_RESULT')
  player.send('START_BETTING')
  player.send('PLACE_BET', { amount: 10 })
  expect((await player.room('CARDS_DEALT')).players[0].hand).toHaveLength(2)
  const room = await player.room('ROUND_RESET')
  expect(room.phase).toBe('waiting')
  expect(room.players[0]).toMatchObject({ bet: 0, hand: [] })
})

test('GAP-06 斷線重連後不在房內，離開與要牌都沒有回應', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  first.close()
  await second.wait('PLAYER_LEFT')
  const again = await Player.login('test-a')
  again.send('HIT')
  again.send('LEAVE_ROOM')
  expect(await again.flush()).toEqual([])
})

test('GAP-07 WebSocket 未驗證身分，可改寫他人的餘額', async () => {
  hub = await startHub('K Q 10 9')
  await login({ idToken: 'test-victim' })
  const attacker = await Player.login('test-victim', 500_000)
  await createRoom(attacker)
  attacker.send('START_BETTING')
  attacker.send('PLACE_BET', { amount: 10 })
  attacker.send('STAND')
  await attacker.wait('GAME_RESULT')
  expect(hub.db.get('blackjack-players/test-victim')).toMatchObject({ balance: 500_010 })
})

test('GAP-08 字串下注獲勝後，餘額變成字串相接', async () => {
  const player = await deal('K Q 10 9', '100')
  player.send('STAND')
  expect((await player.room('GAME_RESULT')).players[0].balance).toBe('1000100')
})

test('GAP-09 牌局中離開不會輸掉下注', async () => {
  const [first] = await dealTable('10 6 10 7 10 9 K', ['test-a', 'test-b'])
  first.send('LEAVE_ROOM')
  await first.wait('LEFT_ROOM')
  await createRoom(first)
  expect(first.messages.at(-1)?.room?.players[0].balance).toBe(1000)
})

test('GAP-10 已停牌的玩家離開，輪到的玩家被跳過', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 6 10 9', ['test-a', 'test-b', 'test-c'])
  first.send('STAND')
  expect((await second.room('YOUR_TURN')).currentPlayerId).toBe('test-b')
  first.send('LEAVE_ROOM')
  expect((await second.room('PLAYER_LEFT')).currentPlayerId).toBe('test-c')
  second.send('HIT')
  expect(errors(await second.flush())).toEqual(['Not your turn'])
})

test('GAP-11 最後一位離開後，輪次回到已停牌的玩家，牌局卡住', async () => {
  const [first, second] = await dealTable('10 8 10 7 10 9', ['test-a', 'test-b'])
  first.send('STAND')
  await second.wait('YOUR_TURN')
  second.send('LEAVE_ROOM')
  const room = await first.room('PLAYER_LEFT')
  expect(room).toMatchObject({ phase: 'playing', currentPlayerId: 'test-a' })
  expect(room.players[0].status).toBe('stand')
  first.send('HIT')
  expect(errors(await first.flush())).toEqual(['Cannot hit'])
})

test('GAP-12 同一人可重複入座', async () => {
  hub = await startHub()
  const player = await Player.login('test-a')
  player.send('JOIN_ROOM', { roomId: await createRoom(player) })
  expect((await player.room('ROOM_JOINED')).players.map((p) => p.id)).toEqual(['test-a', 'test-a'])
})

test('GAP-13 房主看到手牌後可重開，取消該局', async () => {
  const player = await deal('10 6 10 9')
  player.send('START_BETTING')
  expect(await player.room('BETTING_STARTED')).toMatchObject({ phase: 'betting', roundNumber: 2 })
})
