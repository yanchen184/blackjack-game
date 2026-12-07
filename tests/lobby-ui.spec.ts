import { expect, test, type Page } from '@playwright/test'
import { startHub, type Hub } from './support/hub'
import type { TicketClaims } from './support/lobby'

const SHOTS = 'dist/screenshots'
const SUB = '0b6f1c2e-6a59-4c1e-9a43-5f0d6c7e8a91'
const LOBBY_ID = `lobby-${SUB}`
/** 不連真的 Firebase；Google 帳號未登入。 */
const FIREBASE_STUB = `
export const signInWithGoogle = async () => null
export const signOutUser = async () => {}
export const getIdToken = async () => null
export const onAuthChange = (callback) => { callback(null); return () => {} }
`

let hub: Hub | undefined

test.afterEach(async () => {
  await hub?.stop()
  hub = undefined
})

/** 大廳 SDK 的替身：session／ticket／logout 的行為與 game-lobby 的 sdk/yc-game-auth.js 對齊，每次 ticket() 都是新簽的票證。 */
function sdkStub(origin: string, signedIn: boolean): string {
  return `
let user = ${signedIn ? JSON.stringify({ id: SUB, name: '大廳測試玩家' }) : 'null'}
export async function session() { return { user } }
export async function ticket(gameId) {
  if (!user) throw new Error('請先登入大廳')
  window.__lobbyTicketFor = gameId
  return (await fetch(${JSON.stringify(origin)} + '/api/ticket?aud=' + encodeURIComponent(gameId))).json()
}
export function loginUrl(returnTo) {
  return ${JSON.stringify(origin)} + '/login.html?return=' + encodeURIComponent(returnTo)
}
export async function logout() { user = null; window.__lobbyLoggedOut = true; return { ok: true } }
`
}

async function open(page: Page, options: { signedIn?: boolean; claims?: TicketClaims; cards?: string; sdk?: 'ok' | 'down' } = {}) {
  hub = await startHub(options.cards ?? '')
  const { origin } = hub.lobby
  await page.route(`${origin}/sdk/yc-game-auth.js`, (route) =>
    options.sdk === 'down'
      ? route.abort('connectionrefused')
      : route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: sdkStub(origin, options.signedIn ?? true),
        }))
  await page.route(`${origin}/api/ticket*`, async (route) =>
    route.fulfill({
      contentType: 'application/json',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ ticket: await hub!.lobby.sign(options.claims) }),
    }))
  await page.route('**/src/firebase.ts*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FIREBASE_STUB }))
  await page.route(`${origin}/login.html*`, (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>遊戲王大廳登入</h1>' }))
  await page.goto('./')
}

test('SSO-UI-01 已登入大廳：進入 21 點、玩完一局、餘額寫入、登出回登入頁', async ({ page }) => {
  await open(page, { cards: 'K Q 10 9' })
  const enter = page.getByRole('button', { name: '以大廳帳號「大廳測試玩家」進入' })
  await expect(enter).toBeEnabled()
  await page.screenshot({ path: `${SHOTS}/sso-login.png` })
  await enter.click()
  await expect(page.getByText('已連線')).toBeVisible()
  await expect(page.getByText('大廳測試玩家').first()).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __lobbyTicketFor: string }).__lobbyTicketFor)).toBe('blackjack')
  await page.screenshot({ path: `${SHOTS}/sso-lobby.png` })

  await page.getByRole('button', { name: '+ 建立房間' }).click()
  await page.getByRole('button', { name: '開始遊戲' }).click()
  await page.getByRole('button', { name: '下注 $10' }).click()
  await page.getByRole('button', { name: '停牌' }).click()
  await expect(page.getByText(/贏了 \(\+\$10\)/)).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/sso-result.png` })
  await expect.poll(() => (hub!.db.get(`blackjack-players/${LOBBY_ID}`) as { balance?: number })?.balance).toBe(1010)

  await page.getByRole('button', { name: '← 離開' }).click()
  await page.getByRole('button', { name: '登出' }).click()
  await expect(page.getByRole('button', { name: '用遊戲王大廳帳號登入' })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __lobbyLoggedOut?: boolean }).__lobbyLoggedOut)).toBe(true)
  await page.screenshot({ path: `${SHOTS}/sso-logout.png` })
})

test('SSO-UI-02 未登入大廳：按鈕帶著目前網址轉到大廳登入頁', async ({ page }) => {
  await open(page, { signedIn: false })
  await page.getByRole('button', { name: '用遊戲王大廳帳號登入' }).click()
  await expect(page.getByRole('heading', { name: '遊戲王大廳登入' })).toBeVisible()
  const url = new URL(page.url())
  expect(url.origin).toBe(hub!.lobby.origin)
  expect(url.searchParams.get('return')).toMatch(/\/blackjack-game\/$/)
})

test('SSO-UI-03 票證過期：登入頁顯示原因且不建立玩家', async ({ page }) => {
  const now = Math.floor(Date.now() / 1000)
  await open(page, { claims: { iat: now - 900, exp: now - 600 } })
  await page.getByRole('button', { name: '以大廳帳號「大廳測試玩家」進入' }).click()
  await expect(page.getByText('大廳帳號登入失敗：票證已過期')).toBeVisible()
  await page.screenshot({ path: `${SHOTS}/sso-expired.png` })
  expect([...hub!.db.keys()].filter((key) => key.startsWith('blackjack-players/'))).toEqual([])
})

test('SSO-UI-04 連不上大廳：大廳按鈕停用，Google 登入仍可用', async ({ page }) => {
  await open(page, { sdk: 'down' })
  await expect(page.getByRole('button', { name: '連不上遊戲王大廳' })).toBeDisabled()
  await expect(page.getByRole('button', { name: '使用 Google 帳號登入' })).toBeEnabled()
})
