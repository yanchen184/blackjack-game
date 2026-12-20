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
公布結果後 SHALL 保留結果 8 秒（`worker/hub.js` 的 `RESULT_HOLD_MS`，`GAME_RESULT.nextRoundInMs` 告知畫面），畫面倒數剩餘秒數，倒數中結果不被清掉；房主可提前按「下一局」，時間到回到等待，房主可再開一局。

#### Scenario: 再開一局（ROOM-04）
- **WHEN** 回到等待後房主開始
- **THEN** 進入第 2 局下注；`GAME_RESULT.nextRoundInMs` 為 8000，`ROUND_RESET` 在結算後至少 7.5 秒才到

#### Scenario: 結算倒數（UI-09）
- **WHEN** 單人打到公布結果
- **THEN** 顯示「結果保留 N 秒，之後回到開局前」從 8 倒數，倒數到 1～3 秒時結果與「下一局」仍在；時間到出現「開始遊戲」、倒數消失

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
結算後 8 秒內開的新局 SHALL 不受上一局的計時器影響。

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
斷線的玩家 SHALL 保留座位 30 秒（Game Hub 的 `RECONNECT_CONFIG.TIMEOUT_MS`，可由環境變數 `RECONNECT_TIMEOUT_MS` 調整），期間同桌玩家收到 `PLAYER_DISCONNECTED`。保留時間內重新登入 SHALL 回到原牌局，同桌玩家收到 `PLAYER_RECONNECTED`；超過保留時間 SHALL 依「離開後牌局繼續」移出房間，同桌玩家收到 `PLAYER_LEFT`（`reason: 'timeout'`）。保留期間輪次停在斷線的玩家身上。房間狀態的玩家帶 `reconnectMs`（剩餘保留毫秒，未斷線為 null）；畫面 SHALL 在斷線玩家座位顯示「斷線中 N 秒」，輪到他時顯示「等待重連 N 秒」與「等待重連（剩 N 秒，逾時移出牌桌）」提示，重連後拿掉；逾時移出時顯示「某某 斷線逾時，已移出牌桌」。

#### Scenario: 保留時間內重連（ROOM-13）
- **WHEN** 兩人同桌，輪到的第一位斷線後在保留時間內重新登入
- **THEN** 同桌收到 `PLAYER_DISCONNECTED`（帶 `timeoutMs`），房間狀態的 `reconnectMs` 在保留時間內；登入回應帶回原房間且仍輪到他，`PLAYER_RECONNECTED` 的房間狀態 `reconnectMs` 為 null；停牌後輪到第二位，該局兩人一起結算，沒有人被移出

#### Scenario: 超過保留時間（ROOM-14）
- **WHEN** 輪到的第一位斷線且超過保留時間
- **THEN** 同桌玩家收到 `PLAYER_LEFT`（`reason: 'timeout'`），輪次交給第二位；第一位再登入時沒有房間，要牌回「Not in a room」

#### Scenario: 從畫面重連（UI-05）
- **WHEN** 單人牌局中瀏覽器的連線中斷，畫面自動重連
- **THEN** 回到原牌局，可以停牌並看到結算

#### Scenario: 同桌看到斷線（UI-10）
- **WHEN** 兩人同桌，第二位關閉連線，之後重新登入；再關一次並超過保留時間
- **THEN** 第二位座位顯示「斷線中」與秒數，輪到他時顯示「等待重連」；重新登入後標示消失；逾時後出現「斷線逾時，已移出牌桌」提示、座位移除、該局照常結算

### Requirement: 離開即放棄下注
牌局中離開（含斷線超過保留時間）的玩家 SHALL 輸掉本局下注，記一場輸，輪次交給下一位。畫面上，有下注且已發牌、結果尚未公布時按「離開」SHALL 先跳確認框，說明會輸掉的金額（分牌時寫明兩手都輸與合計），按鈕至少 44px；「留下來」或 Esc 取消。其他時候按「離開」直接離開。

#### Scenario: 發牌後離開（ROOM-16）
- **WHEN** 兩人同桌，第一位發牌後離開
- **THEN** 餘額 990、戰績 1 場 1 輸，輪到第二位

#### Scenario: 從畫面離開（UI-08）
- **WHEN** 390 寬，開局前按「離開」；另開一桌在自己回合按「離開」；分牌後再按「離開」並確認
- **THEN** 開局前直接回大廳；牌局中跳出「牌局進行中，確定離開？」與「本局下注 $10 會直接判輸」，兩顆按鈕至少 44px，「留下來」關閉；分牌後顯示「兩手 $10＋$10 都會判輸，共輸掉 $20」，確認後回大廳、餘額 $980

### Requirement: 莊家回合不能加入
莊家翻牌到結算之間 SHALL 拒絕加入房間，結果只含本局玩家。

#### Scenario: 翻牌後加入（ROOM-17）
- **WHEN** 莊家回合中有人要加入
- **THEN** 回「Game in progress」，結果只有原本的玩家

### Requirement: 房間設定驗證
建房設定 SHALL 是整數且在範圍內：最低注 ≥ 1、最高注 ≤ 10000 且不小於最低注、1～5 人、1～8 副牌。

#### Scenario: 不合理的設定（ROOM-18）
- **WHEN** 最低注為 -100、0、1.5，5 人以上，最高注小於最低注，9 副牌，或最高注為字串
- **THEN** 七次都回「Invalid room settings」；合理的設定照原值建立

### Requirement: 籌碼不足觀戰與重領
餘額不足最低注的玩家 SHALL 在該局觀戰，其餘玩家照常開局；餘額不足時可重領到 1000 元，戰績記一次重領；餘額足夠時拒絕重領。全桌都付不起最低注時 SHALL 不能開始下注。

#### Scenario: 一人籌碼不足（ROOM-19）
- **WHEN** 一位玩家餘額 5，房主開始下注
- **THEN** 該玩家本局不發牌、不列入結果；重領後餘額 1000，房主重領被拒

#### Scenario: 全桌籌碼不足（ROOM-20）
- **WHEN** 唯一的玩家餘額 5，要求開始下注
- **THEN** 回「No player can cover the minimum bet」

#### Scenario: 從畫面重領（UI-06）
- **WHEN** 大廳帳號餘額 5，進大廳、建房、按開始，再按「重領 $1,000 籌碼」
- **THEN** 大廳與牌桌顯示不足提示，開始時顯示「沒有玩家付得起最低注，先重領籌碼再開局」；重領後可打完一局，餘額 1010

### Requirement: 畫面的點擊區與版面
桌機 1440 與手機 390 寬的每個階段，可點元素 SHALL 至少 44px、沒有水平捲動、標題（含房號）完整顯示；他人已下注時座位顯示「已下注」。

#### Scenario: 兩人同桌一局（SCREEN-1440、SCREEN-390）
- **WHEN** 從登入、大廳、等待、下注、自己回合、他人回合打到結算
- **THEN** 每個階段都通過上述檢查，截圖存在 `docs/screenshots/polish/`

#### Scenario: 手機上他人回合的長名字標題（SCREEN-390）
- **WHEN** 390 寬、輪到名字很長的玩家（`test-bot-with-long-name`）
- **THEN** 標題只截斷名字，「的回合」完整顯示在畫面內（`src/pages/GamePage.tsx:93`、`tests/screens.spec.ts:79`）

#### Scenario: 手機結算時他人列的長名字（SCREEN-390）
- **WHEN** 390 寬結算、同桌玩家名字很長
- **THEN** 他人列寬度上限 9rem、名字截斷，畫面沒有水平捲動（`src/components/PlayerSlot.tsx:74`）

#### Scenario: 對照目標稿的比對截圖（PIXEL-1440、PIXEL-390）
- **WHEN** 以 `PIXEL_MATCH=1` 執行 `tests/pixel-match.spec.ts`
- **THEN** 1440 與 390 各產出大廳、對局、結算的 viewport 截圖到 `docs/pixel-match/actual/`，與 `docs/pixel-match/targets/` 的差異記在 `docs/pixel-match/README.md`

### Requirement: 牌局中不能重開
後端 SHALL 只在等待或公布結果後接受開始下注；下注中與玩家回合中 SHALL 拒絕。

#### Scenario: 下注中與看牌後重開（ROOM-15）
- **WHEN** 房主在下注中、或看到手牌後要求開始下注
- **THEN** 兩次都回「Round in progress」，原局照常結算為第 1 局

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ROOM-01～ROOM-20 | `tests/protocol.spec.ts` | 通過 |
| UI-01、UI-02、UI-04～UI-06、UI-08～UI-10 | `tests/ui.spec.ts` | 通過 |
| SCREEN-1440、SCREEN-390 | `tests/screens.spec.ts` | 通過 |
| PIXEL-1440、PIXEL-390 | `tests/pixel-match.spec.ts`、`docs/pixel-match/README.md` | 通過（需 `PIXEL_MATCH=1`） |

讀碼得出、未實測：

- 斷線的玩家輪到自己時，同桌最多等 30 秒才換人（測試把保留時間設為 4 秒）。

