import { expect, test, type Page, type WebSocketRoute } from '@playwright/test'
import { startHub, type Hub } from './support/hub'

const SHOTS = 'artifacts/screenshots'
const FIREBASE_STUB = `
const user = { uid: 'test-a', email: 'a@example.test', displayName: 'a' }
let listener = () => {}
export const signInWithGoogle = async () => {
  if (window.failSignIn) throw new Error('popup closed')
  listener(user)
  return user
}
export const signOutUser = async () => listener(null)
export const getIdToken = async () => 'test-a'
export const onAuthChange = (callback) => {
  listener = callback
  callback(null)
  return () => {}
}
`

let hub: Hub | undefined

test.afterEach(async () => {
  await hub?.stop()
  hub = undefined
})

async function open(page: Page, cards = ''): Promise<void> {
  hub = await startHub(cards)
  await page.route('**/src/firebase.ts*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FIREBASE_STUB }))
  await page.goto('./')
}

async function enterLobby(page: Page, cards = ''): Promise<void> {
  await open(page, cards)
  await page.getByRole('button', { name: '使用 Google 帳號登入' }).click()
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
  await page.screenshot({ path: `${SHOTS}/lobby.png` })
  await playToStand(page)
  await expect(page.getByText(/贏了 \(\+\$10\)/)).toBeVisible()
  await expect(page.getByText('$1,010').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/result.png` })
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible({ timeout: 8000 })
})

test('UI-02 公布結果後才能按「下一局」，按下後可再玩完一局', async ({ page }) => {
  await enterLobby(page, '10 8 10 9')
  await playToStand(page)
  await page.getByRole('heading', { name: '本局結束！' }).waitFor()
  expect(await page.getByRole('button', { name: '下一局' }).count()).toBe(0)
  await page.getByRole('button', { name: '下一局' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await page.getByRole('button', { name: '停牌' }).click()
  await expect(page.getByText('test-a: 輸了 ($-10)')).toBeVisible()
  await expect(page.getByText('$980').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/second-round.png` })
})

test('UI-03 Google 登入失敗時顯示錯誤訊息，可再按登入', async ({ page }) => {
  await page.addInitScript('window.failSignIn = true')
  await open(page)
  await page.getByRole('button', { name: '使用 Google 帳號登入' }).click()
  await expect(page.getByText('Google 登入失敗')).toBeVisible()
  await expect(page.getByRole('button', { name: '使用 Google 帳號登入' })).toBeEnabled()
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
  await expect(page.getByText('test-a: 輸了 ($-10)')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/reconnect.png` })
})

test('UI-04 Hub 重啟並重連後回到大廳，可再建立房間', async ({ page }) => {
  await enterLobby(page)
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
  await hub?.stop()
  hub = await startHub()
  await expect(page.getByRole('button', { name: '+ 建立房間' })).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
})
