# 21 點缺漏清單

依 `screen-inventory.md` 整理。P1＝影響正確操作或結果，P2＝資訊不足，P3＝規則細節或體驗。「條」欄同 `screen-inventory.md`。

| # | 優先 | 缺漏 | 條 | 證據 |
|---|------|------|----|------|
| 1 | P1 | 已修（UI-08）：牌局中按「離開」沒有確認，誤按直接輸掉下注（分牌時兩手都輸） | 離開即放棄下注、ROOM-21 | `src/pages/GamePage.tsx:129-134` 直接呼叫 `onLeaveRoom` |
| 2 | P1 | 已修（UI-09，改為保留 8 秒並倒數）：結算 5 秒後結果直接消失、回到等待，沒有倒數，玩家來不及看清派彩 | ROOM-04 | `worker/hub.js:521` 5 秒後 `resetRound`；`src/hooks/useWebSocket.ts:155-161` 收到 `ROUND_RESET` 清掉 `results` |
| 3 | P1 | 已修（UI-10）：同桌玩家斷線時畫面沒有任何標示，大家只看到輪次卡住 | ROOM-13、ROOM-14 | `worker/hub.js:213` 送 `PLAYER_DISCONNECTED`；`src/hooks/useWebSocket.ts:112` 起的 switch 沒處理 |
| 4 | P2 | Blackjack（前兩張 21，賠 3:2）與一般補到 21 點都寫「21點」，看不出賠率差別 | RULE-01、RULE-16 | `src/components/PlayerSlot.tsx:21`、`:29`；`src/pages/GamePage.tsx:35` |
| 5 | P2 | 莊家先看牌成立時直接跳到結算，畫面不說明「莊家 Blackjack」 | RULE-14、RULE-15 | `worker/game/room.js:347-348`；`src/pages/GamePage.tsx:305-308` 只列勝負 |
| 6 | P2 | 莊家蓋牌期間不顯示明牌點數，玩家要自己算 | RULE-12 | `src/pages/GamePage.tsx:172` `hidden` 時 `value` 為 undefined；`current/desk-2-playing.png` |
| 7 | P2 | 含 A 的手牌只顯示一個點數，沒有軟點數（如 7／17） | RULE-10 | `src/components/Hand.tsx:61-65` |
| 8 | P2 | 大廳與牌桌都沒有回遊戲王大廳（game.yanchen.app）的入口 | — | `src/pages/LobbyPage.tsx` 無連結；`src/lobby.ts:5` 只用於 SDK |
| 9 | P3 | 莊家明牌 A 時沒有保險與平賠（標準規則）；規格也未收錄，要做需先改 round-rules | 標準 | `worker/game/room.js:347-348` 只先看牌；`openspec/specs/round-rules/spec.md` 無保險 |
| 10 | P3 | 沒有投降（標準規則，多數賭場可選）；規格未收錄 | 標準 | `worker/hub.js:346-472` 無對應訊息 |
| 11 | P3 | 錯誤訊息 3 秒自動消失，手機上可能看不到 | — | `src/hooks/useWebSocket.ts:196` |
| 12 | P3 | 配色是深綠賭桌，與 game.yanchen.app 大廳的桌遊俱樂部風格（奶油底、墨藍頂欄）不一致 | — | `current/desk-2-playing.png`、`current/phone-3-result.png` |

## 其他

- 舊工作區 `boxfish`（分支 `yanchen184/openspec-pixel-match`）的未提交狀態是所有追蹤檔被刪除、只剩 `node_modules/`，沒有內容性改動，與本步無關，未合併也未刪除。
- 既有 `targets/`、`actual/`、`compare/` 與 `README.md` 是上一輪 pixel-match，本輪新目標稿用 `desk-*`、`phone-*` 檔名，不覆蓋舊檔。
