import { expect, test } from '@playwright/test'
import { randomRounds } from '../scripts/simulate.mjs'

interface RoundResult {
  playerId: string
  payout: number
  outcome: string
  initialBet: number
  balanceDelta: number
}

interface Round {
  results: RoundResult[]
  contested: boolean
  dealer: { value: number; cards: number }
  cardsConserved: boolean
  leaks: number[]
}

test('[INV-01..04] 隨機 2000 局：派彩、莊家停牌、牌張數與暗牌不變量都成立', () => {
  let checked = 0
  for (const round of randomRounds(2000, 7) as Iterable<Round>) {
    for (const r of round.results) {
      expect(r.balanceDelta, 'INV-01 餘額變化 = 派彩').toBe(r.payout)
      expect(r.payout, 'INV-01 派彩下限').toBeGreaterThanOrEqual(-2 * r.initialBet)
      expect(r.payout, 'INV-01 派彩上限').toBeLessThanOrEqual(2 * r.initialBet)
      if (r.outcome === 'blackjack') expect(r.payout, 'INV-01 blackjack 賠 3:2 捨去').toBe(Math.floor(1.5 * r.initialBet))
    }
    if (round.contested) expect(round.dealer.value, 'INV-02 莊家停在 17 以上').toBeGreaterThanOrEqual(17)
    else expect(round.dealer.cards, 'INV-02 沒有要比的手牌時莊家不補牌').toBe(2)
    expect(round.cardsConserved, 'INV-03 牌張數守恆').toBe(true)
    expect(round.leaks, 'INV-04 暗牌在莊家回合前不外露').toEqual([])
    checked++
  }
  expect(checked).toBe(2000)
})
