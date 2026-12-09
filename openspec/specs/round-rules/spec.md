# round-rules

## Purpose

單局的點數、莊家補牌、勝負與賠付。房間與輪次見 table-flow。程式基準為本 repo 的前端（`src/`）與 Cloudflare Worker 後端（`worker/`）。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 點數
A SHALL 算 11 點，超過 21 點時改算 1 點；J、Q、K 算 10 點。

#### Scenario: A 改算 1 點（RULE-10）
- **WHEN** 玩家拿 A、5，再補 K、4
- **THEN** 點數為 20，勝過莊家 17 點

### Requirement: Blackjack
前兩張合計 21 點 SHALL 賠下注的 1.5 倍並捨去小數。

#### Scenario: 玩家 blackjack（RULE-01）
- **WHEN** 下注 25，玩家拿 A、K，莊家 19 點
- **THEN** 玩家贏 37

#### Scenario: 雙方 blackjack（RULE-02）
- **WHEN** 玩家與莊家前兩張都是 21 點
- **THEN** 平手，餘額不變

### Requirement: 比牌
雙方都沒爆牌時 SHALL 由點數高者勝，贏輸皆為一倍下注，同點平手。

#### Scenario: 玩家較高（RULE-03）
- **WHEN** 玩家 20 點，莊家 19 點
- **THEN** 玩家贏 10

#### Scenario: 玩家較低（RULE-04）
- **WHEN** 玩家 18 點，莊家 19 點
- **THEN** 玩家輸 10

#### Scenario: 同點（RULE-05）
- **WHEN** 雙方都是 19 點
- **THEN** 平手

### Requirement: 莊家補牌
莊家未滿 17 點 SHALL 補牌，17 點以上停牌，含軟 17。

#### Scenario: 軟 17（RULE-06）
- **WHEN** 莊家拿 A、6
- **THEN** 莊家停在 17 點

#### Scenario: 16 點（RULE-07）
- **WHEN** 莊家拿 10、6
- **THEN** 莊家補一張

### Requirement: 爆牌
超過 21 點 SHALL 算爆牌；玩家爆牌即輸。

#### Scenario: 莊家爆牌（RULE-08）
- **WHEN** 莊家 26 點，玩家未爆
- **THEN** 玩家贏 10

#### Scenario: 玩家爆牌（RULE-09）
- **WHEN** 玩家補牌後 26 點
- **THEN** 玩家輸 10

### Requirement: 加倍
加倍 SHALL 只限前兩張且餘額足夠兩倍下注；補一張後結束，以兩倍下注結算。

#### Scenario: 加倍獲勝（RULE-11）
- **WHEN** 下注 10，玩家加倍後勝出
- **THEN** 玩家贏 20

#### Scenario: 不符條件（RULE-13）
- **WHEN** 玩家已補牌，或餘額不足兩倍下注
- **THEN** 拒絕加倍

### Requirement: 分牌
前兩張點數相同（10、J、Q、K 都算 10）且餘額足夠兩倍下注時，玩家 SHALL 能分牌一次：拆成兩手、各押原下注，每手各補一張，先打第一手再打第二手，兩手分開結算。分 A 後兩手各補一張即自動停牌；分牌後補到 21 點自動停牌；分牌後的兩張 21 點算 21 點、賠 1:1，不算 blackjack。分牌後可以加倍，條件是總下注加上該手下注不超過餘額。牌局中離開時兩手下注都算放棄。

#### Scenario: 兩手各自行動（RULE-20）
- **WHEN** 下注 10，玩家 8、8 分牌，第一手補 3 後加倍補到 21，第二手補到 18 停牌，莊家 17 點
- **THEN** 第一手贏 20、第二手贏 10，總下注 30，派彩 +30，餘額 1030

#### Scenario: 分 A（RULE-21）
- **WHEN** 玩家 A、A 分牌，第一手補 K、第二手補 5，莊家 17 點
- **THEN** 兩手都自動停牌；第一手 21 點贏 10（不是 blackjack），第二手 16 點輸 10，合計平手

#### Scenario: 10 點牌分牌（RULE-22）
- **WHEN** 玩家 K、10 分牌，第一手停牌
- **THEN** 輪到第二手（activeHand 為 1），停牌後結算

#### Scenario: 拒絕分牌（RULE-23）
- **WHEN** 兩張點數不同、這局已分過牌，或餘額不足兩倍下注
- **THEN** 分別回「Can only split a pair」、「Already split」、「Insufficient balance to split」

#### Scenario: 分牌後離開（ROOM-21）
- **WHEN** 下注 10 分牌後離開房間
- **THEN** 餘額 980，記一場輸

### Requirement: 補到 21 點自動停牌
玩家補牌後點數為 21 時 SHALL 自動停牌，輪到下一位。

#### Scenario: 補到 21（RULE-16）
- **WHEN** 玩家拿 5、6，補 K
- **THEN** 自動停牌，以 21 點對莊家 18 點勝出

### Requirement: 全員爆牌時莊家不補牌
所有參與的玩家都爆牌時，莊家 SHALL 只翻開暗牌，不補牌。

#### Scenario: 全員爆牌（RULE-17）
- **WHEN** 唯一的玩家補牌爆掉，莊家為 10、6
- **THEN** 莊家停在 16 點，玩家輸 10

### Requirement: 莊家先看牌
莊家明牌為 A 或 10 點時 SHALL 先看暗牌；若為 blackjack，發牌後直接進入莊家回合，玩家不能補牌或加倍，沒有 blackjack 的玩家輸一倍下注。沒有 blackjack 時照常輪流行動。

#### Scenario: 明牌 A 且 blackjack（RULE-14）
- **WHEN** 玩家 7、7，莊家 A、K
- **THEN** 玩家不行動，輸 10

#### Scenario: 明牌 10 點且 blackjack（RULE-15）
- **WHEN** 玩家 10、8，莊家 K、A
- **THEN** 玩家不行動，輸 10

#### Scenario: 先看牌成立後要牌（RULE-18）
- **WHEN** 莊家先看牌成立後，玩家送出加倍與補牌
- **THEN** 兩次都回「Not in playing phase」，結算為輸 10

#### Scenario: 明牌 A 沒有 blackjack（RULE-19）
- **WHEN** 莊家 A、7，玩家 10、9
- **THEN** 進入玩家回合，玩家停牌後贏 10

### Requirement: 隨機牌局的不變量
任意牌局 SHALL 滿足：餘額變化等於派彩；派彩在負兩倍到正兩倍下注之間（分牌時為負四倍到正四倍）；分牌的手不算 blackjack；blackjack 剛好賠 1.5 倍捨去；有要比的手牌時莊家停在 17 以上，否則莊家不補牌；牌張數守恆；莊家回合前不外露暗牌。

#### Scenario: 隨機 2000 局（INV-01..05）
- **WHEN** 以固定種子隨機跑 2000 局
- **THEN** 每局都滿足上述條件

### Requirement: 機器人自我對局指標
以基本策略的機器人跑 5 人桌 200000 局，指標 SHALL 落在 `docs/acceptance.md` 第 2 段的範圍；基本策略 SHALL 在 500 局對戰中多數時候領先學莊家的玩家。

#### Scenario: 單手指標（BAL-01..06）
- **WHEN** 跑 5 人桌 200000 局
- **THEN** 每注期望值 -3%～+0.5%、blackjack 率 4.3%～5.3%、平手率 7.5%～10%、莊家爆牌率 25%～31%、加倍比例 5%～15%，各座位期望值差 ≤ 1.5 個百分點

#### Scenario: 技術勝過運氣（BAL-07/08）
- **WHEN** 基本策略與學莊家的玩家對戰 1000 場、每場 500 局
- **THEN** 基本策略領先超過 75% 的場次，每注期望值高至少 3 個百分點

### Requirement: 隱藏莊家第二張牌
莊家翻牌前，後端 SHALL 不送出第二張牌，點數只含第一張。

#### Scenario: 檢查網路訊息（RULE-12）
- **WHEN** 檢查翻牌前收到的全部訊息
- **THEN** 第二張只有 `hidden`，點數為第一張的點數

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| RULE-01～RULE-19 | `tests/protocol.spec.ts` | 通過 |
| INV-01..04 | `tests/invariants.spec.ts` | 通過 |
| BAL-01..08 | `tests/balance.spec.ts`、`scripts/simulate.mjs` | 通過 |

讀碼得出、未實測：

- 分牌只能一次，沒有保險與投降；理由見 `docs/acceptance.md`「刻意偏離的規則」。
- 每局重新洗牌；測試使用固定牌序，沒有驗證洗牌的隨機性。
