import { expect, test } from '@playwright/test'
import { simulateDuel, simulateTable } from '../scripts/simulate.mjs'

const SEED = 21

test.describe('L4 機器人自我對局（docs/acceptance.md 第 2 段）', () => {
  test.setTimeout(120_000)

  test('[BAL-01..06] 5 人桌 200000 局的單手指標在通過範圍內', () => {
    const table = simulateTable(200_000, SEED)

    expect(table.ev, '基本策略每注期望值').toBeGreaterThanOrEqual(-0.03)
    expect(table.ev, '基本策略每注期望值').toBeLessThanOrEqual(0.005)
    expect(table.seatSpread, '各座位期望值差').toBeLessThanOrEqual(0.015)
    expect(table.blackjackRate, 'blackjack 率').toBeGreaterThanOrEqual(0.043)
    expect(table.blackjackRate, 'blackjack 率').toBeLessThanOrEqual(0.053)
    expect(table.pushRate, '平手率').toBeGreaterThanOrEqual(0.075)
    expect(table.pushRate, '平手率').toBeLessThanOrEqual(0.1)
    expect(table.dealerBustRate, '莊家爆牌率').toBeGreaterThanOrEqual(0.25)
    expect(table.dealerBustRate, '莊家爆牌率').toBeLessThanOrEqual(0.31)
    expect(table.doubleRate, '加倍比例').toBeGreaterThanOrEqual(0.05)
    expect(table.doubleRate, '加倍比例').toBeLessThanOrEqual(0.15)
    for (const [choice, share] of Object.entries(table.decisionShare)) {
      expect(share as number, `${choice} 佔比`).toBeLessThanOrEqual(0.8)
    }
  })

  test('[BAL-07/08] 基本策略在 500 局對戰中贏過學莊家的玩家', () => {
    const duel = simulateDuel(1000, 500, SEED + 1)

    expect(duel.strongAheadRate, '強方領先比例').toBeGreaterThan(0.75)
    expect(duel.strongEv - duel.weakEv, '強弱每注期望值差').toBeGreaterThanOrEqual(0.03)
  })
})
