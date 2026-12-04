# table-flow

## Purpose

開房、下注、輪流、結算與離開。賠付見 round-rules。程式基準為前端 `d99d63a`、後端 `love-letter-server` `aeb2566`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 開局與下注
SHALL 只有房主能開始；下注須在 10～500 元與餘額內。

#### Scenario: 限制（ROOM-01）
- **WHEN** 非房主要求開始，或下注 9、501 或超過餘額
- **THEN** 拒絕並回傳原因

### Requirement: 輪流行動
全員下注後 SHALL 才發牌，並依入座順序行動；牌局中不能加入。

#### Scenario: 兩人同桌（ROOM-02）
- **WHEN** 第一位停牌
- **THEN** 輪到第二位；在此之前第二位的動作與第三人的加入都被拒絕

### Requirement: 人數
一桌 SHALL 最多 5 人。

#### Scenario: 第六人（ROOM-03）
- **WHEN** 房內已有 5 人時再加入
- **THEN** 拒絕加入

### Requirement: 下一局
結算 5 秒後 SHALL 回到等待，房主可再開一局。

#### Scenario: 再開一局（ROOM-04）
- **WHEN** 回到等待後房主開始
- **THEN** 進入第 2 局下注

### Requirement: 畫面流程
登入回應含戰績時，畫面 SHALL 可從大廳玩到結算並顯示新餘額。

#### Scenario: 單人一局（UI-01）
- **WHEN** 在測試中補上戰績欄位，再建房、下注、停牌並獲勝
- **THEN** 顯示「贏了 (+$10)」與 $1,010，之後回到等待

### Requirement: 缺口：太早開下一局會停掉 Game Hub
結算完成前收到開始下注，目前 SHALL 使整個 Game Hub 行程結束。同一行程的其他遊戲也會停止。

#### Scenario: 翻牌後、結算前（GAP-03）
- **WHEN** 莊家翻牌後立刻開始下注
- **THEN** 行程結束，紀錄為 `Not in result phase`

#### Scenario: 翻牌前（GAP-04）
- **WHEN** 最後一位停牌後立刻開始下注
- **THEN** 行程結束，紀錄為 `Not in dealer phase`

#### Scenario: 從畫面操作（GAP-15）
- **WHEN** 房主在「下一局」出現時立刻按下
- **THEN** 行程結束

### Requirement: 缺口：新局被清掉
結算後 5 秒內開的新局，目前 SHALL 被上一局的計時器清掉。

#### Scenario: 立刻開新局（GAP-05）
- **WHEN** 結算後馬上開始並完成發牌
- **THEN** 下注與手牌被清空，回到等待

### Requirement: 缺口：斷線後回不了牌局
斷線的玩家目前 SHALL 被移出房間，重連後無法恢復。

#### Scenario: 重連（GAP-06）
- **WHEN** 玩家斷線後重連，再要牌或離開
- **THEN** 後端沒有回應

#### Scenario: 畫面卡住（GAP-17）
- **WHEN** Game Hub 重啟且畫面重連後按「離開」
- **THEN** 仍停在舊房間

### Requirement: 缺口：離開會打亂牌局
牌局中有人離開時，目前 SHALL 不扣下注，輪次也可能出錯。

#### Scenario: 逃避輸局（GAP-09）
- **WHEN** 下注並發牌後離開
- **THEN** 餘額不變

#### Scenario: 跳過玩家（GAP-10）
- **WHEN** 已停牌的第一位離開，當時輪到第二位
- **THEN** 變成輪到第三位

#### Scenario: 牌局卡住（GAP-11）
- **WHEN** 最後一位在自己的回合離開
- **THEN** 輪到已停牌的玩家，無法繼續

### Requirement: 缺口：入座與重開沒有檢查
後端目前 SHALL 允許重複入座，也允許房主在牌局中重開。

#### Scenario: 重複入座（GAP-12）
- **WHEN** 玩家加入自己所在的房間
- **THEN** 同一人出現兩次

#### Scenario: 看牌後重開（GAP-13）
- **WHEN** 房主看到手牌後要求開始下注
- **THEN** 該局取消，進入下一局

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ROOM-01～ROOM-04 | `tests/protocol.spec.ts` | 通過 |
| UI-01 | `tests/ui.spec.ts` | 通過（補上戰績欄位） |
| GAP-03～GAP-06、GAP-09～GAP-13 | `tests/protocol.spec.ts` | 缺口已重現 |
| GAP-15、GAP-17 | `tests/ui.spec.ts` | 缺口已重現 |

讀碼得出、未實測：

- 下注階段唯一未下注的玩家離開後，不會自動發牌。
- 餘額低於最低下注的玩家會卡住整桌。
- 莊家翻牌後、結算前可以加入房間，新人會被算進該局。
- 房間設定由客戶端送入，沒有驗證。
