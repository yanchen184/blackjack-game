# 21 點畫面清單

規則依據：標準賭場 21 點，以本 repo 的 OpenSpec 為準，「條」欄為需求編號：
[round-rules](../../openspec/specs/round-rules/spec.md)（RULE-、INV-）、[table-flow](../../openspec/specs/table-flow/spec.md)（ROOM-、UI-、SCREEN-）、[account](../../openspec/specs/account/spec.md)（ACCT-）。標「標準」者為一般賭場規則、本 repo 規格未收錄。
程式依據：commit `6e8310a`。截圖見 `current/`：只截對局中與結算（桌機 1440×900、手機 390×844），其餘狀態以程式位置說明。

`current/` 截圖來源：本機測試環境（`PIXEL_MATCH=1 npx playwright test pixel-match -g "對局與結算"`，同一份前端，Worker 後端跑在本機、發牌固定），**不是正式站**。原因：正式站要大廳帳號，本機沒有可重用的測試帳號（`artifacts/prod/accounts.json` 不存在），大廳也沒有刪除帳號的功能（`game-lobby/src/account-store.js` 只刪 session 與登入紀錄），註冊後無法依規定在結束前刪除，所以不註冊。

✅ 有　⚠️ 有但不足（見 gap-list）　❌ 沒有

| # | 畫面／狀態 | 條 | 必須看得到 | 必須能做 | 現況 | 程式位置 |
|---|-----------|----|-----------|---------|------|---------|
| 1 | 登入 | ACCT 遊戲王大廳帳號登入 | 大廳帳號名稱、讀取／失敗狀態 | 以大廳帳號進入 | ✅ | `src/pages/LoginPage.tsx:46`、`:53-57` |
| 2 | 遊戲大廳 | — | 連線狀態、名稱與餘額、房間列表（房號、階段、人數）、戰績 | 建立房間、重新整理、加入、登出、回遊戲王大廳 | ⚠️ 沒有回遊戲王大廳的入口 | `src/pages/LobbyPage.tsx:67-75`、`:100`、`:113`、`:139-161`、`:197-200` |
| 3 | 籌碼不足 | ROOM-19、UI-06 | 「不足最低注」、本局觀戰 | 重領 $1,000 | ✅ | `src/pages/LobbyPage.tsx:122-128`、`src/pages/GamePage.tsx:111-122` |
| 4 | 等待開局 | ROOM-01 | 房號、第 N 局、座位 | 房主「開始遊戲」；其他人看到等待 | ✅ | `src/pages/GamePage.tsx:212-226` |
| 5 | 下注 | ROOM-01、ROOM-08 | 下注範圍 $10–$500、餘額、目前下注 | 選籌碼、清除、下注 | ✅ | `src/components/BetSelector.tsx:16`、`:26-53` |
| 6 | 已下注等待 | ROOM-02 | 我的下注額、他人「已下注／下注中」 | — | ✅ | `src/pages/GamePage.tsx:243-248`、`src/components/PlayerSlot.tsx:16-17`、`:95` |
| 7 | 發牌（莊家一明一暗） | RULE-12 | 莊家明牌與蓋牌、明牌點數 | — | ⚠️ 蓋牌時不顯示明牌點數，見 `current/desk-2-playing.png` | `src/pages/GamePage.tsx:169-176`（`hidden` 時 `value` 傳 undefined） |
| 8 | 輪到我 | ROOM-02 | 「輪到你了」、我的手牌與點數 | 要牌、停牌 | ✅ | `src/pages/GamePage.tsx:97`、`:252-267` |
| 9 | 加倍 | RULE-11、RULE-13 | 加倍後下注額 | 加倍（只在兩張牌且餘額夠時） | ✅ | `src/pages/GamePage.tsx:83`、`:268-276` |
| 10 | 分牌 | RULE-20～23 | 兩手牌、目前打哪一手、總下注 | 分牌（同點數、一次） | ✅ | `src/pages/GamePage.tsx:84`、`:277-285`；`src/components/PlayerSlot.tsx:50-75` |
| 11 | 保險／平賠（莊家明牌 A） | 標準 | 保險提示、保險金額（下注一半） | 買／不買保險；手上 blackjack 時選平賠 | ❌ 只先看牌，沒有保險 | `worker/game/room.js:347-348`；規格無此項 |
| 12 | 投降 | 標準 | — | 前兩張時投降、退回一半下注 | ❌ | 規格與 `worker/game/room.js` 無此動作 |
| 13 | 他人回合 | ROOM-02 | 「X 的回合」、他人手牌 | 不能行動 | ✅ | `src/pages/GamePage.tsx:97-101`、`:289-291` |
| 14 | 點數（軟／硬） | RULE-10 | 含 A 時的軟點數（如 7／17） | — | ⚠️ 只顯示一個值 | `src/components/Hand.tsx:61-65` |
| 15 | 爆牌／補到 21 停牌 | RULE-09、RULE-16 | 爆牌、21 標示 | — | ✅ | `src/components/PlayerSlot.tsx:20`、`src/components/Hand.tsx:38-39`、`:65` |
| 16 | Blackjack（前兩張 21） | RULE-01 | 「Blackjack」、3:2 賠付 | — | ⚠️ 與一般 21 點同樣寫「21點」 | `src/components/PlayerSlot.tsx:21`、`:29`；`src/pages/GamePage.tsx:35`；`worker/game/room.js:334` |
| 17 | 莊家先看牌成立 | RULE-14、RULE-15 | 莊家 Blackjack、本局直接結算的原因 | — | ⚠️ 直接跳結算，沒有說明 | `worker/game/room.js:347-348`；`src/pages/GamePage.tsx:305-308` 只寫勝負 |
| 18 | 莊家回合 | 莊家補牌 RULE-06、RULE-07 | 莊家翻牌、補牌、17 點停 | — | ✅ | `src/pages/GamePage.tsx:103`、`:293` |
| 19 | 結算（我贏） | UI-01 | 每人勝負、派彩、新餘額、莊家點數 | 房主「下一局」 | ✅ 見 `current/desk-3-result.png` | `src/pages/GamePage.tsx:295-333`、`src/components/PlayerSlot.tsx:83-90` |
| 20 | 結算（他人爆牌） | RULE-09 | 爆牌與 −派彩 | — | ✅ 見 `current/phone-3-result.png` | 同上 |
| 21 | 結算後回等待 | ROOM-04 | 剩幾秒回到等待 | 房主可提早開下一局 | ⚠️ 5 秒後結果直接消失，無倒數 | `worker/hub.js:521`；`src/hooks/useWebSocket.ts:155-161` |
| 22 | 離開 | 離開即放棄下注 | 牌局中離開會輸掉下注 | 離開（含確認） | ⚠️ 一按就離開，無確認 | `src/pages/GamePage.tsx:129-134` |
| 23 | 自己斷線 | UI-05 | 「連線中斷，正在重新連線」 | 自動重連 | ✅ | `src/pages/GamePage.tsx:158-162` |
| 24 | 他人斷線 | ROOM-13、ROOM-14 | 哪位玩家斷線、保留座位 | — | ❌ 後端有送，前端不處理 | `worker/hub.js:213`；`src/hooks/useWebSocket.ts:112` 的 switch 無 `PLAYER_DISCONNECTED` |
| 25 | 錯誤訊息 | ROOM-01 等 | 被拒原因 | — | ✅ 3 秒後消失 | `src/App.tsx:68-75`、`src/hooks/useWebSocket.ts:193-197` |
| 26 | 手機直向 | SCREEN-390 | 莊家、我的手牌、他人列、行動鈕在首屏 | 行動鈕固定在底 | ✅ 見 `current/phone-2-playing.png` | `src/pages/GamePage.tsx:208-211` |
