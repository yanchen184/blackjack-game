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

/** 後端登入回應缺少 stats，補上後才能進入大廳。 */
async function enterLobby(page: Page, cards = ''): Promise<void> {
  await page.route('**/api/blackjack/login', async (route) => {
    const response = await route.fetch()
    const body = await response.json()
    const stats = { totalGames: 0, wins: 0, losses: 0, blackjacks: 0 }
    await route.fulfill({ response, json: { ...body, player: { ...body.player, stats } } })
  })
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

test('UI-01 補上戰績欄位後，可從登入玩到結算並回到等待', async ({ page }) => {
  await enterLobby(page, 'K Q 10 9')
  await page.screenshot({ path: `${SHOTS}/lobby.png` })
  await playToStand(page)
  await expect(page.getByText(/贏了 \(\+\$10\)/)).toBeVisible()
  await expect(page.getByText('$1,010').first()).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/result.png` })
  await expect(page.getByRole('button', { name: '開始遊戲' })).toBeVisible({ timeout: 8000 })
})

test('GAP-14 正常登入後整頁空白', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await open(page)
  await page.getByRole('button', { name: '使用 Google 帳號登入' }).click()
  await expect(page.locator('#root')).toBeEmpty()
  expect(pageErrors.join()).toContain('totalGames')
  await page.screenshot({ path: `${SHOTS}/login-blank.png` })
})

test('GAP-15 「下一局」在結算前就能按，按下後 Game Hub 停止', async ({ page }) => {
  await enterLobby(page, '10 8 10 9')
  await playToStand(page)
  await page.getByRole('button', { name: '下一局' }).click()
  await expect.poll(() => hub?.exited()).toBe(true)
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
