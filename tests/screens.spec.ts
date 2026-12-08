import { expect, test, type Page } from '@playwright/test'
import { Player, startHub, type Hub } from './support/hub'
import { LOBBY_PLAYER_NAME, openWithLobby } from './support/lobby-page'

const SHOTS = 'docs/screenshots/polish'
const MIN_TARGET = 44
let hub: Hub | undefined
let bot: Player | undefined

test.afterEach(async () => {
  bot?.close()
  bot = undefined
  await hub?.stop()
  hub = undefined
})

/** 回傳畫面上小於 44px 的可點元素、是否出現水平捲動，以及被截斷的標題。 */
async function layoutProblems(page: Page): Promise<{ small: string[]; overflow: boolean; clipped: string[] }> {
  return page.evaluate((min) => {
    const small = [...document.querySelectorAll<HTMLElement>('button, a[href], input, select')]
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({ el, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < min || box.height < min)
      .map(({ el, box }) => `${(el.textContent || el.getAttribute('aria-label') || el.tagName).trim()} ${Math.round(box.width)}x${Math.round(box.height)}`)
    const clipped = [...document.querySelectorAll<HTMLElement>('h1, h2')]
      .filter((el) => el.offsetParent !== null && el.scrollWidth > el.clientWidth)
      .map((el) => el.textContent ?? '')
    return { small, overflow: document.documentElement.scrollWidth > window.innerWidth, clipped }
  }, MIN_TARGET)
}

async function shoot(page: Page, width: number, stage: string): Promise<void> {
  const problems = await layoutProblems(page)
  expect(problems.small, `${width} ${stage}：可點元素至少 ${MIN_TARGET}px`).toEqual([])
  expect(problems.overflow, `${width} ${stage}：沒有水平捲動`).toBe(false)
  expect(problems.clipped, `${width} ${stage}：標題（含房號）完整顯示`).toEqual([])
  await page.screenshot({ path: `${SHOTS}/${width}-${stage}.png`, fullPage: true })
}

for (const [width, height] of [[1440, 900], [390, 844]] as const) {
  test(`SCREEN-${width} 兩人同桌打完一局：每個階段的點擊區與版面`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    // 房主 10 6、第二位 9 9、莊家 10 7；房主要牌拿到 4。
    hub = await startHub('10 6 9 9 10 7 4')
    await openWithLobby(page, hub)
    await shoot(page, width, '1-login')

    await page.getByRole('button', { name: `以大廳帳號「${LOBBY_PLAYER_NAME}」進入` }).click()
    await expect(page.getByText('已連線')).toBeVisible()
    await shoot(page, width, '2-lobby')

    await page.getByRole('button', { name: '+ 建立房間' }).click()
    const heading = await page.getByRole('heading', { name: /^房間 / }).textContent()
    const roomId = heading!.replace('房間 ', '').trim()
    // 正式站的帳號名常很長，用長名字驗手機列不會被撐破。
    bot = await Player.login('test-bot-with-long-name')
    bot.send('JOIN_ROOM', { roomId })
    await bot.wait('ROOM_JOINED')
    await expect(page.getByText('test-bot')).toBeVisible()
    await shoot(page, width, '3-waiting')

    await page.getByRole('button', { name: '開始遊戲' }).click()
    await bot.wait('BETTING_STARTED')
    bot.send('PLACE_BET', { amount: 10 })
    await expect(page.getByRole('button', { name: '下注 $10' })).toBeVisible()
    await expect(page.getByLabel('座位').getByText('已下注')).toBeVisible()
    await shoot(page, width, '4-betting')

    await page.getByRole('button', { name: '下注 $10' }).click()
    await expect(page.getByRole('button', { name: '要牌' })).toBeVisible()
    await shoot(page, width, '5-my-turn')

    await page.getByRole('button', { name: '要牌' }).click()
    await expect(page.getByText('20').first()).toBeVisible()
    await page.getByRole('button', { name: '停牌' }).click()
    await bot.wait('YOUR_TURN')
    await expect(page.getByText(/等待 test-bot-with-long-name 行動中/)).toBeVisible()
    // 長名字只截名字，「的回合」要完整留在畫面內。
    await expect(page.getByText('的回合', { exact: true })).toBeInViewport({ ratio: 1 })
    await shoot(page, width, '6-other-turn')

    bot.send('STAND')
    await expect(page.getByText('本局結束！')).toBeVisible()
    await expect(page.getByText(/贏了 \(\+\$10\)/).first()).toBeVisible()
    await shoot(page, width, '7-result')
  })
}
