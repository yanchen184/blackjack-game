# table-flow

## Purpose

開房、下注、輪流、結算與離開。賠付見 round-rules。程式基準為本 repo 的前端（`src/`）與 Cloudflare Worker 後端（`worker/`）。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

### Requirement: 下注金額
下注 SHALL 是整數。

#### Scenario: 字串或小數（ROOM-08）
- **WHEN** 下注不是整數
- **THEN** 拒絕，餘額不變

### Requirement: 結算前不能開下一局
從莊家回合開始到公布結果，後端 SHALL 拒絕開始下注；畫面 SHALL 在公布結果後才顯示「下一局」。

#### Scenario: 太早開始（ROOM-05）
- **WHEN** 結算完成前要求開始下注
- **THEN** 拒絕並回傳原因，原局照常結算，Game Hub 繼續運作

#### Scenario: 從畫面操作（UI-02）
- **WHEN** 公布結果後按「下一局」
- **THEN** 可以再玩完一局

### Requirement: 立刻開新局
結算後 5 秒內開的新局 SHALL 不受上一局的計時器影響。

#### Scenario: 打完新局（ROOM-06）
- **WHEN** 結算後馬上開始
- **THEN** 新局可以打完

### Requirement: 結算失敗
莊家回合或結算出錯時 SHALL 取消該局，Game Hub 繼續運作。

#### Scenario: 無牌可補（ROOM-07）
- **WHEN** 莊家要補牌但牌組已空
- **THEN** 該局取消，回到等待

### Requirement: 畫面流程
玩家 SHALL 可從登入玩到結算，並看到新餘額。

#### Scenario: 單人一局（UI-01）
- **WHEN** 登入、建房、下注、停牌並獲勝
- **THEN** 顯示「贏了 (+$10)」與 $1,010，之後回到等待

### Requirement: 離開後牌局繼續
有人離開時，其餘玩家的牌局 SHALL 繼續：輪次留在原本的玩家；離開的是輪到的玩家時交給下一位，沒人可行動時由莊家結算；下注中其餘玩家都已下注時直接發牌。斷線超過保留時間視同離開。

#### Scenario: 已停牌的玩家離開（ROOM-09）
- **WHEN** 三人同桌，第一位停牌後離開，當時輪到第二位
- **THEN** 仍輪到第二位，第二位可以要牌

#### Scenario: 輪到的玩家離開（ROOM-10）
- **WHEN** 第一位停牌，第二位與第三位依序在自己的回合離開
- **THEN** 輪次交給第三位，之後由莊家結算，只剩第一位

#### Scenario: 下注中離開（ROOM-11）
- **WHEN** 第一位已下注，第二位離開
- **THEN** 直接發牌，只發給第一位

### Requirement: 同時只能在一個房間
已在房內的玩家 SHALL 不能再建立或加入房間。

#### Scenario: 重複入座（ROOM-12）
- **WHEN** 玩家加入自己所在的房間，或再建立房間
- **THEN** 兩者都回「Already in a room」

### Requirement: 重連後回到大廳
Game Hub 不再保留座位時，畫面重連後 SHALL 回到大廳。

#### Scenario: Game Hub 重啟（UI-04）
- **WHEN** 在房內時 Game Hub 重啟，畫面自動重連
- **THEN** 回到大廳，可再建立房間

### Requirement: 斷線保留座位
斷線的玩家 SHALL 保留座位 30 秒（Game Hub 的 `RECONNECT_CONFIG.TIMEOUT_MS`，可由環境變數 `RECONNECT_TIMEOUT_MS` 調整），期間同桌玩家收到 `PLAYER_DISCONNECTED`。保留時間內重新登入 SHALL 回到原牌局，同桌玩家收到 `PLAYER_RECONNECTED`；超過保留時間 SHALL 依「離開後牌局繼續」移出房間。保留期間輪次停在斷線的玩家身上。

#### Scenario: 保留時間內重連（ROOM-13）
- **WHEN** 兩人同桌，輪到的第一位斷線後在保留時間內重新登入
- **THEN** 登入回應帶回原房間且仍輪到他；停牌後輪到第二位，該局兩人一起結算，沒有人被移出

#### Scenario: 超過保留時間（ROOM-14）
- **WHEN** 輪到的第一位斷線且超過保留時間
- **THEN** 同桌玩家收到 `PLAYER_LEFT`，輪次交給第二位；第一位再登入時沒有房間，要牌回「Not in a room」

#### Scenario: 從畫面重連（UI-05）
- **WHEN** 單人牌局中瀏覽器的連線中斷，畫面自動重連
- **THEN** 回到原牌局，可以停牌並看到結算

### Requirement: 缺口：離開不扣下注
牌局中離開的玩家目前 SHALL 不輸掉下注。應否扣注沒有規則來源，待決。

#### Scenario: 逃避輸局（GAP-09）
- **WHEN** 下注並發牌後離開
- **THEN** 餘額不變

### Requirement: 牌局中不能重開
後端 SHALL 只在等待或公布結果後接受開始下注；下注中與玩家回合中 SHALL 拒絕。

#### Scenario: 下注中與看牌後重開（ROOM-15）
- **WHEN** 房主在下注中、或看到手牌後要求開始下注
- **THEN** 兩次都回「Round in progress」，原局照常結算為第 1 局

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ROOM-01～ROOM-15 | `tests/protocol.spec.ts` | 通過 |
| UI-01、UI-02、UI-04、UI-05 | `tests/ui.spec.ts` | 通過 |
| GAP-09 | `tests/protocol.spec.ts` | 缺口已重現，規則待決 |

讀碼得出、未實測：

- 畫面不處理 `PLAYER_DISCONNECTED`、`PLAYER_RECONNECTED`，同桌玩家看不出誰斷線。
- 斷線的玩家輪到自己時，同桌最多等 30 秒才換人。

- 餘額低於最低下注的玩家會卡住整桌。
- 莊家翻牌後、結算前可以加入房間，新人會被算進該局。
- 房間設定由客戶端送入，沒有驗證；牌組數過大可能耗盡記憶體。
- 結算期間離開也可能躲掉輸掉的注。
