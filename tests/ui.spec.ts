import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { Player, startHub, type Hub } from './support/hub'
import { LOBBY_PLAYER_ID, LOBBY_PLAYER_NAME, openWithLobby } from './support/lobby-page'

const SHOTS = 'artifacts/screenshots'
let hub: Hub | undefined

test.afterEach(async () => {
  await hub?.stop()
  hub = undefined
})

async function open(page: Page, cards = ''): Promise<void> {
  hub = await startHub(cards)
  await openWithLobby(page, hub)
}

async function enterLobby(page: Page, cards = ''): Promise<void> {
  await open(page, cards)
  await page.getByRole('button', { name: `以大廳帳號「${LOBBY_PLAYER_NAME}」進入` }).click()
  await expect(page.getByText('已連線')).toBeVisible()
}

async function playToStand(page: Page): Promise<void> {
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await page.getByRole('button', { name: '停牌' }).click()
}

test('UI-01 從登入玩到結算並回到等待', async ({ page }) => {
  await enterLobby(page, 'K Q 10 9')
  await expect(page.getByText('可加倍、分牌一次，不提供保險／投降')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/lobby.png` })
  await playToStand(page)
  await expect(page.getByText(/贏了 \(\+\$10\)/)).toBeVisible()
  await expect(page.getByText('$1,010').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/result.png` })
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible({ timeout: 12_000 })
})

test('UI-02 公布結果後才能按「下一局」，按下後可再玩完一局', async ({ page }) => {
  await enterLobby(page, '10 8 10 9')
  await playToStand(page)
  await page.getByRole('heading', { name: '本局結束！' }).waitFor()
  expect(await page.getByRole('button', { name: '下一局' }).count()).toBe(0)
  await page.getByRole('button', { name: '下一局' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await page.getByRole('button', { name: '停牌' }).click()
  await expect(page.getByText(`${LOBBY_PLAYER_NAME}: 輸了 (-$10)`)).toBeVisible()
  await expect(page.getByText('$980').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/second-round.png` })
})

test('UI-05 牌局中斷線，自動重連後回到原牌局並可停牌結算', async ({ page }) => {
  const sockets: WebSocketRoute[] = []
  await page.routeWebSocket(/\/ws\/blackjack$/, (ws) => {
    sockets.push(ws)
    ws.connectToServer()
  })
  await enterLobby(page, '10 6 10 9')
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await expect(page.getByRole('button', { name: '停牌' })).toBeVisible()
  const opened = sockets.length
  await sockets[opened - 1].close()
  await expect.poll(() => sockets.length, { timeout: 10_000 }).toBe(opened + 1)
  await expect(page.getByRole('button', { name: '停牌' })).toBeVisible()
  await page.getByRole('button', { name: '停牌' }).click()
  await expect(page.getByText(`${LOBBY_PLAYER_NAME}: 輸了 (-$10)`)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/reconnect.png` })
})

test('UI-04 Hub 重啟並重連後回到大廳，可再建立房間', async ({ page }) => {
  await enterLobby(page)
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
  await hub?.restart()
  await expect(page.getByRole('button', { name: '+ 建立房間' })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
})

test('UI-06 籌碼不足最低注：大廳與牌桌都提示並可重領 $1,000，重領後能開局', async ({ page }) => {
  hub = await startHub('K Q 10 9')
  await hub.setPlayer(LOBBY_PLAYER_ID, { name: LOBBY_PLAYER_NAME, balance: 5 })
  await openWithLobby(page, hub)
  await page.getByRole('button', { name: `以大廳帳號「${LOBBY_PLAYER_NAME}」進入` }).click()
  await expect(page.getByText('籌碼不足最低注 $10，可免費補回 $1,000 繼續玩。')).toBeVisible()

  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByText('餘額不足最低注 $10，本局觀戰。')).toBeVisible()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await expect(page.getByRole('alert')).toContainText('沒有玩家付得起最低注，先重領籌碼再開局')
  await page.screenshot({ path: `${SHOTS}/sit-out.png` })

  await page.getByRole('button', { name: '重領 $1,000 籌碼' }).click()
  await expect(page.getByText('$1,000').first()).toBeVisible()
  await expect(page.getByText('餘額不足最低注 $10，本局觀戰。')).toHaveCount(0)
  await playToStandInRoom(page)
  await expect(page.getByText(/贏了 \(\+\$10\)/)).toBeVisible()
  expect(await hub.player(LOBBY_PLAYER_ID)).toMatchObject({ balance: 1010, stats: { rebuys: 1 } })
})

async function playToStandInRoom(page: Page): Promise<void> {
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await page.getByRole('button', { name: '停牌' }).click()
}

for (const view of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
  test(`UI-07 分牌：兩手各自要牌、停牌並分開結算（${view.name}）`, async ({ page }) => {
    await page.setViewportSize({ width: view.width, height: view.height })
    await enterLobby(page, '8 8 10 7 3 10 K')
    await page.getByRole('button', { name: '+ 建立房間' }).click()
    await page.getByRole('button', { name: '開始遊戲' }).click()
    await page.getByRole('button', { name: '下注 $10' }).click()
    await page.getByRole('button', { name: '分牌' }).click()
    await expect(page.getByTestId('split-hand-0')).toHaveAttribute('data-active', 'true')
    await page.screenshot({ path: `${SHOTS}/split-${view.name}.png` })
    await page.getByRole('button', { name: '加倍' }).click()
    await expect(page.getByTestId('split-hand-1')).toHaveAttribute('data-active', 'true')
    await page.getByRole('button', { name: '停牌' }).click()
    await expect(page.getByText('第 1 手 21 贏', { exact: false })).toBeVisible()
    await expect(page.getByText('$1,030').first()).toBeVisible()
    await page.screenshot({ path: `${SHOTS}/split-result-${view.name}.png` })
  })
}

async function expectTouchTarget(page: Page, name: string): Promise<void> {
  const box = await page.getByRole('button', { name }).boundingBox()
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44)
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44)
}

test('UI-08 牌局中離開要先確認並說明會輸掉下注，分牌時兩手都輸；開局前離開不用確認', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await enterLobby(page, '8 8 10 7 3 10 K')
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await page.getByRole('button', { name: '← 離開' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: '+ 建立房間' })).toBeVisible()

  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await page.getByRole('button', { name: '← 離開' }).click()
  const dialog = page.getByRole('alertdialog', { name: '牌局進行中，確定離開？' })
  await expect(dialog).toContainText('本局下注 $10 會直接判輸')
  await expectTouchTarget(page, '留下來')
  await expectTouchTarget(page, '確認離開')
  await page.getByRole('button', { name: '留下來' }).click()
  await expect(dialog).toHaveCount(0)

  await page.getByRole('button', { name: '分牌' }).click()
  await page.getByRole('button', { name: '← 離開' }).click()
  await expect(dialog).toContainText('兩手 $10＋$10 都會判輸，共輸掉 $20')
  await page.screenshot({ path: `${SHOTS}/leave-confirm-mobile.png` })
  await page.getByRole('button', { name: '確認離開' }).click()
  await expect(page.getByRole('button', { name: '+ 建立房間' })).toBeVisible()
  await expect(page.getByText('$980').first()).toBeVisible()
})

test('UI-09 結算畫面倒數 8 秒，倒數中結果保留，時間到才回到開局前', async ({ page }) => {
  await enterLobby(page, '10 8 10 9')
  await playToStand(page)
  const countdown = page.getByTestId('next-round-countdown')
  await expect(countdown).toHaveText(/結果保留 [78] 秒，之後回到開局前/)
  await page.screenshot({ path: `${SHOTS}/result-countdown.png` })
  await expect(countdown).toHaveText(/結果保留 [1-3] 秒/, { timeout: 8_000 })
  await expect(page.getByText(`${LOBBY_PLAYER_NAME}: 輸了 (-$10)`)).toBeVisible()
  await expect(page.getByRole('button', { name: '下一局' })).toBeVisible()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible({ timeout: 6_000 })
  await expect(countdown).toHaveCount(0)
})

test('UI-10 同桌玩家斷線時座位顯示保留秒數，輪到他顯示等待重連，重連後消失，逾時移出有提示', async ({ page }) => {
  await enterLobby(page, '10 8 10 7 10 9')
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
  const roomId = (await page.locator('h1').textContent())?.trim().split(/\s+/).pop() ?? ''
  let other = await Player.login('test-b')
  other.send('JOIN_ROOM', { roomId })
  const otherName = (await other.room('ROOM_JOINED')).players.find((p) => p.id === 'test-b')?.name ?? ''
  expect(otherName).not.toBe('')
  await expect(page.getByText(otherName).first()).toBeVisible()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await other.wait('BETTING_STARTED')
  other.send('PLACE_BET', { amount: 10 })
  await page.getByRole('button', { name: '下注 $10' }).click()

  other.close()
  const badge = page.getByTestId('reconnect-badge')
  await expect(badge).toHaveText(/斷線中 [34] 秒/)
  await page.getByRole('button', { name: '停牌' }).click()
  await expect(badge).toHaveText(/等待重連 \d 秒/)
  await expect(page.getByTestId('awaiting-reconnect')).toContainText(`${otherName} 斷線了，等待重連`)
  await page.screenshot({ path: `${SHOTS}/player-disconnected.png` })

  other = await Player.login('test-b')
  await expect(badge).toHaveCount(0)
  await expect(page.getByTestId('awaiting-reconnect')).toHaveCount(0)

  other.close()
  await expect(badge).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: `${otherName} 斷線逾時，已移出牌桌` })).toBeVisible({ timeout: 8_000 })
  await expect(badge).toHaveCount(0)
  await expect(page.getByText(/贏了|輸了|平手/).first()).toBeVisible()
})
