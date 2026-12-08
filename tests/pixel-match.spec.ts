import { expect, test, type Page } from '@playwright/test'
import { Player, startHub, type Hub } from './support/hub'
import { LOBBY_PLAYER_ID, LOBBY_PLAYER_NAME, openWithLobby } from './support/lobby-page'

/**
 * 產出 docs/pixel-match/actual/ 的 viewport 截圖，資料對齊 docs/pixel-match/targets/ 的目標稿。
 * 只在 PIXEL_MATCH=1 時執行：`PIXEL_MATCH=1 npx playwright test pixel-match`。
 */
test.skip(!process.env.PIXEL_MATCH, '只在 PIXEL_MATCH=1 時產生比對截圖')

const OUT = 'docs/pixel-match/actual'
const SIZES = [[1440, 900], [390, 844]] as const
let hub: Hub | undefined
let bots: Player[] = []

test.afterEach(async () => {
  bots.forEach((bot) => bot.close())
  bots = []
  await hub?.stop()
  hub = undefined
})

async function bot(id: string): Promise<Player> {
  const player = await Player.login(id)
  bots.push(player)
  return player
}

async function enterLobby(page: Page, width: number, height: number): Promise<void> {
  await page.setViewportSize({ width, height })
  await openWithLobby(page, hub!)
  await page.getByRole('button', { name: `以大廳帳號「${LOBBY_PLAYER_NAME}」進入` }).click()
  await expect(page.getByText('已連線')).toBeVisible()
}

/** 截 viewport 並記下主要元素的位置，供差異表量測。 */
async function shoot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

for (const [width, height] of SIZES) {
  test(`PIXEL-${width} 大廳：三間不同階段的房間與戰績`, async ({ page }) => {
    hub = await startHub()
    await hub.setPlayer(LOBBY_PLAYER_ID, {
      name: LOBBY_PLAYER_NAME,
      balance: 1000,
      stats: { totalGames: 12, wins: 7, losses: 4, draws: 1, blackjacks: 2, biggestWin: 15 },
    })
    const waiting = await bot('test-bot')
    waiting.send('CREATE_ROOM')
    await waiting.wait('ROOM_CREATED')
    const betting = await bot('test-bot-2')
    betting.send('CREATE_ROOM')
    await betting.wait('ROOM_CREATED')
    betting.send('START_BETTING')
    await betting.wait('BETTING_STARTED')
    const playing = await bot('test-bot-3')
    playing.send('CREATE_ROOM')
    await playing.wait('ROOM_CREATED')
    playing.send('START_BETTING')
    await playing.wait('BETTING_STARTED')
    playing.send('PLACE_BET', { amount: 10 })
    await playing.wait('YOUR_TURN')

    await enterLobby(page, width, height)
    await expect(page.getByRole('listitem').filter({ hasText: '遊戲中' })).toBeVisible()
    await shoot(page, `${width}-lobby`)
  })

  test(`PIXEL-${width} 對局與結算：輪到我、本局結束`, async ({ page }) => {
    // 房主 10 6、test-bot 9 9、莊家 10 7；房主要牌 5 得 21，test-bot 要牌 K 爆牌。
    hub = await startHub('10 6 9 9 10 7 5 13')
    await enterLobby(page, width, height)
    await page.getByRole('button', { name: '+ 建立房間' }).click()
    const heading = await page.getByRole('heading', { name: /^房間 / }).textContent()
    const other = await bot('test-bot')
    other.send('JOIN_ROOM', { roomId: heading!.replace('房間 ', '').trim() })
    await other.wait('ROOM_JOINED')
    await page.getByRole('button', { name: '開始遊戲' }).click()
    await other.wait('BETTING_STARTED')
    other.send('PLACE_BET', { amount: 10 })
    await page.getByRole('button', { name: '下注 $10' }).click()
    await expect(page.getByRole('button', { name: '要牌' })).toBeVisible()
    await shoot(page, `${width}-playing`)

    await page.getByRole('button', { name: '要牌' }).click()
    await expect(page.getByText('21').first()).toBeVisible()
    await other.wait('YOUR_TURN')
    other.send('HIT')
    await expect(page.getByText('本局結束！')).toBeVisible()
    await expect(page.getByRole('button', { name: '下一局' })).toBeVisible()
    await shoot(page, `${width}-result`)
  })
}
