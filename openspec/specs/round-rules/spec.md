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

### Requirement: 隱藏莊家第二張牌
莊家翻牌前，後端 SHALL 不送出第二張牌，點數只含第一張。

#### Scenario: 檢查網路訊息（RULE-12）
- **WHEN** 檢查翻牌前收到的全部訊息
- **THEN** 第二張只有 `hidden`，點數為第一張的點數

### Requirement: 莊家 blackjack 與三張 21 點
莊家 blackjack 對玩家三張以上的 21 點，目前 SHALL 算平手。一般規則是莊家勝，本專案沒有文件說明要用哪一種。

#### Scenario: 三張 21 點（GAP-01）
- **WHEN** 玩家三張 7，莊家拿 A、K
- **THEN** 平手

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| RULE-01～RULE-13 | `tests/protocol.spec.ts` | 通過 |
| GAP-01 | `tests/protocol.spec.ts` | 已重現，規則待決 |

讀碼得出、未實測：

- 沒有分牌、保險與投降；21 點不會自動停牌。
- 每局重新洗牌；測試使用固定牌序，沒有驗證洗牌的隨機性。
- 玩家全部爆牌時，莊家仍會補牌。
