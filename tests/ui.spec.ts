import { expect, test, type Page } from '@playwright/test'
import { startHub, type Hub } from './support/hub'

const SHOTS = 'dist/screenshots'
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

test('GAP-16 Google 登入失敗時沒有錯誤訊息', async ({ page }) => {
  await page.addInitScript('window.failSignIn = true')
  await open(page)
  const failed = page.waitForEvent('console', (message) => message.text().includes('Sign-in error'))
  await page.getByRole('button', { name: '使用 Google 帳號登入' }).click()
  await failed
  await expect(page.getByRole('button', { name: '使用 Google 帳號登入' })).toBeEnabled()
  await expect(page.getByText('Google 登入失敗')).toHaveCount(0)
})

test('GAP-17 Hub 重啟並重連後留在舊房間，按離開沒有反應', async ({ page }) => {
  await enterLobby(page)
  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
  await hub?.stop()
  const loggedIn = page.waitForEvent('console', (message) => message.text().includes('LOGGED_IN'))
  hub = await startHub()
  await loggedIn
  await page.getByRole('button', { name: '離開' }).click()
  await page.waitForTimeout(1000)
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible()
})
