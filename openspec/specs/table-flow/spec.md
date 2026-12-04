# table-flow

## Purpose

開房、下注、輪流、結算與離開。賠付見 round-rules。程式基準為本分支的前端，以及 `love-letter-server` 分支 `yanchen184/fix-blackjack-hub`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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
| ROOM-01～ROOM-08 | `tests/protocol.spec.ts` | 通過 |
| UI-01、UI-02 | `tests/ui.spec.ts` | 通過 |
| GAP-06、GAP-09～GAP-13 | `tests/protocol.spec.ts` | 缺口已重現 |
| GAP-17 | `tests/ui.spec.ts` | 缺口已重現 |

讀碼得出、未實測：

- 下注階段唯一未下注的玩家離開後，不會自動發牌。
- 餘額低於最低下注的玩家會卡住整桌。
- 莊家翻牌後、結算前可以加入房間，新人會被算進該局。
- 房間設定由客戶端送入，沒有驗證；牌組數過大可能耗盡記憶體。
- 結算期間離開，或在牌局中另開房間，也可能躲掉輸掉的注。
