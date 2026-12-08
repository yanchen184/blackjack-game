import type { Page } from '@playwright/test'
import type { Hub } from './hub'
import type { TicketClaims } from './lobby'

export const LOBBY_SUB = '0b6f1c2e-6a59-4c1e-9a43-5f0d6c7e8a91'
export const LOBBY_PLAYER_ID = `lobby-${LOBBY_SUB}`
export const LOBBY_PLAYER_NAME = '大廳測試玩家'

/** 大廳 SDK 的替身：session／ticket／logout 的行為與 game-lobby 的 sdk/yc-game-auth.js 對齊，每次 ticket() 都是新簽的票證。 */
function sdkStub(origin: string, signedIn: boolean): string {
  return `
let user = ${signedIn ? JSON.stringify({ id: LOBBY_SUB, name: LOBBY_PLAYER_NAME }) : 'null'}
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

export interface LobbyPageOptions {
  signedIn?: boolean
  claims?: TicketClaims
  sdk?: 'ok' | 'down'
}

/** 把大廳 SDK、票證 API、登入頁換成測試替身，再打開 21 點。 */
export async function openWithLobby(page: Page, hub: Hub, options: LobbyPageOptions = {}): Promise<void> {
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
      body: JSON.stringify({ ticket: await hub.lobby.sign(options.claims) }),
    }))
  await page.route(`${origin}/login.html*`, (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>遊戲王大廳登入</h1>' }))
  await page.goto('./')
}
