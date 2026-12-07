# 遊戲王大廳帳號實測（本機）

2026-12-07，以真實瀏覽器走完整流程，全部步驟通過。截圖在 `docs/screenshots/lobby-sso/`。

| 環境 | 位置 |
|------|------|
| 大廳 | game-lobby，`wrangler dev --port 8797 --persist-to <暫存資料夾>`，帳號存在本機 Durable Object（SQLite） |
| Game Hub | love-letter-server 本機分支 `yanchen184/blackjack-lobby-sso`（未推送），`PORT=8891 LOBBY_ORIGIN=http://localhost:8797`，Firebase 換成本機假 RTDB（8893），牌序固定 |
| 前端 | 本分支，`VITE_API_URL=http://127.0.0.1:8891 VITE_WS_URL=ws://127.0.0.1:8891 VITE_LOBBY_ORIGIN=http://localhost:8797 npx vite --port 5393` |

未寫入正式資料：大廳帳號在本機 SQLite，21 點餘額在本機假 RTDB；Game Hub 擋掉所有非本機的 fetch。

## 流程

| # | 步驟 | 結果 | 截圖 |
|---|------|------|------|
| 1 | 未登入大廳，開 21 點 | 登入頁有「用遊戲王大廳帳號登入」與 Google 登入 | ![](screenshots/lobby-sso/01-game-login-not-signed-in.png) |
| 2 | 按大廳登入，轉到大廳註冊 | 網址 `localhost:8797/login?return=http%3A%2F%2Flocalhost%3A5393%2Fblackjack-game%2F` | ![](screenshots/lobby-sso/02-lobby-register.png) |
| 3 | 註冊完成 | 停在大廳首頁 `localhost:8797/`（大廳不導回 localhost，見限制） | ![](screenshots/lobby-sso/03-lobby-after-register.png) |
| 4 | 回 21 點 | 按鈕變成「以大廳帳號「大廳玩家阿明」進入」 | ![](screenshots/lobby-sso/04-game-login-signed-in.png) |
| 5 | 進入 | 前端向大廳要 `aud=blackjack` 票證，`POST /api/blackjack/login` 與 WebSocket `LOGIN` 只送票證；Hub 驗章後以 `lobby-<大廳 users.id>` 建立玩家，新帳號 $1,000 | ![](screenshots/lobby-sso/05-game-lobby-as-lobby-user.png) |
| 6 | 大廳玩家開房，Google 玩家 test-b 加入 | 兩人同房 | ![](screenshots/lobby-sso/06-room-two-players.png) |
| 7 | 各下注 $10 後停牌（K Q／10 7／莊家 10 9） | 大廳玩家 20 點贏 +$10 → $1,010；test-b 17 點輸 → $990 | ![](screenshots/lobby-sso/07-round-result-lobby-player.png) |
| 8 | 同上，Google 玩家畫面 | 結果一致 | ![](screenshots/lobby-sso/08-round-result-google-player.png) |
| 9 | 離開房間後登出 | 回 21 點登入頁；大廳 `/api/session` 回 `{"user":null}` | ![](screenshots/lobby-sso/09-game-after-logout.png) |
| 10 | 另開瀏覽器登入大廳，把票證換成大廳發給 `memory` 的真票證 | 顯示「大廳帳號登入失敗：票證不是給這款遊戲的」，沒有進入 | ![](screenshots/lobby-sso/10-wrong-audience-ticket.png) |
| 11 | 改票證 payload 的 `sub`，沿用原簽章 | 顯示「大廳帳號登入失敗：票證簽章無效」，沒有進入 | ![](screenshots/lobby-sso/11-tampered-ticket.png) |
| 12 | 查本機大廳資料庫 | `users` 1 筆；`sessions` 剩 1 筆（步驟 9 那筆已刪，剩的是步驟 10 另開的瀏覽器）；`plays` 0 筆（大廳只在首頁點遊戲時寫入，本流程直接開 21 點網址） | ![](screenshots/lobby-sso/12-db-lobby-accountstore.png) |
| 13 | 查 Game Hub 玩家資料 | `blackjack-players/lobby-<users.id>` 餘額 1010、勝 1、最大贏額 10；`blackjack-players/test-b` 餘額 990、敗 1 | ![](screenshots/lobby-sso/13-db-game-hub-players.png) |

## 對大廳 ad2d1fa 重跑（2026-12-07）

大廳 main `ad2d1fa` 加了三項限制：票證與 CORS 只開給 `games.json` 各遊戲 `origins` 登記的網址、票證帶一次性 `jti`、登入後的 `return` 只導回大廳同源或已登記的 https 網址。Game Hub 配合改成每張票證只能登入一次（love-letter-server 本機 commit `bd7eedb`，未推送）。

正式大廳 `game.yanchen.app` 不能用來測：`games.json` 的 `blackjack` 沒有 `origins`，`/api/ticket?aud=blackjack` 帶 `Origin: https://yanchen184.github.io`、`https://blackjack.yanchen.app`、`http://localhost:5393` 都回 403 `{"error":"不允許的來源。"}`。本次用固定版大廳＋隔離模擬器：

| 環境 | 位置 |
|------|------|
| 大廳 | game-lobby `ad2d1fa`，`npx wrangler dev --port 8997 --ip localhost --local-upstream localhost:8997 --persist-to <暫存資料夾>`。少了 `--local-upstream`，請求主機會被改寫成 `game.yanchen.app`，localhost 互配的 CORS 不成立 |
| Game Hub | love-letter-server `bd7eedb`，`PORT=8991 LOBBY_ORIGIN=http://localhost:8997`，Firebase 換成本機假 RTDB（8993），`tests/support/hub-preload.cjs` 固定牌序、擋非本機 fetch |
| 前端 | 本分支，`VITE_API_URL=http://127.0.0.1:8991 VITE_WS_URL=ws://127.0.0.1:8991 VITE_LOBBY_ORIGIN=http://localhost:8997 npx vite --port 5593` |

結果 22/22 通過。截圖在 `docs/screenshots/lobby-sso-ad2d1fa/`，桌機 1280×800、手機 390×844。

| 檢查 | 桌機 | 手機 |
|------|------|------|
| 未登入 → 轉大廳，帶 `return` | ![](screenshots/lobby-sso-ad2d1fa/desktop-01-login-not-signed-in.png) ![](screenshots/lobby-sso-ad2d1fa/desktop-02-lobby-register.png) | ![](screenshots/lobby-sso-ad2d1fa/mobile-01-login-not-signed-in.png) ![](screenshots/lobby-sso-ad2d1fa/mobile-02-lobby-login.png) |
| 註冊／登入後停在大廳首頁（`return` 是 http://localhost，不在白名單） | ![](screenshots/lobby-sso-ad2d1fa/desktop-03-lobby-after-auth.png) | ![](screenshots/lobby-sso-ad2d1fa/mobile-03-lobby-after-auth.png) |
| 回 21 點以大廳帳號進入；REST 與 WebSocket 各取一張票證，`aud=blackjack`、`jti` 不同 | 113 ms 到「已連線」 ![](screenshots/lobby-sso-ad2d1fa/desktop-05-game-lobby.png) | 112 ms ![](screenshots/lobby-sso-ad2d1fa/mobile-05-game-lobby.png) |
| 下注 $10、停牌（K Q 對莊家 10 7） | 3244 ms，贏 +$10，餘額 1010 ![](screenshots/lobby-sso-ad2d1fa/desktop-round-result.png) | 3269 ms，餘額 1020 ![](screenshots/lobby-sso-ad2d1fa/mobile-round-result.png) |
| 用過的票證再打 `POST /api/blackjack/login` | 401 `票證已使用過` | 401 `票證已使用過` |
| 登出 | 大廳 `/api/session` 回 `{"user":null}` ![](screenshots/lobby-sso-ad2d1fa/desktop-07-after-logout.png) | 同左 ![](screenshots/lobby-sso-ad2d1fa/mobile-07-after-logout.png) |
| 錯票 | 竄改 `sub` →「票證簽章無效」 ![](screenshots/lobby-sso-ad2d1fa/desktop-08-bad-ticket-tampered.png) | 給 `memory` 的票證 →「票證不是給這款遊戲的」 ![](screenshots/lobby-sso-ad2d1fa/mobile-08-bad-ticket-wrong-audience.png)；已用過的票證 →「票證已使用過」 ![](screenshots/lobby-sso-ad2d1fa/mobile-08-bad-ticket-replay.png) |

資料庫（兩個流程都登出後查）：

| 資料庫 | 結果 | 截圖 |
|--------|------|------|
| 大廳 AccountStore（本機 SQLite） | `users` 1 筆實測帳號；該帳號 `sessions` 0 筆；`plays` 0 筆 | ![](screenshots/lobby-sso-ad2d1fa/db-lobby-accountstore.png) |
| Game Hub（假 RTDB） | `blackjack-players/lobby-<users.id>` 餘額 1020、勝 2、敗 0、共 2 局 | ![](screenshots/lobby-sso-ad2d1fa/db-game-hub-players.png) |

一次性檢查的自動測試：`tests/lobby.spec.ts` SSO-06（同一張票證 REST、WebSocket 都只能用一次；沒有 `jti` 的票證以 payload 雜湊判斷）。已用編號只存在 Game Hub 記憶體，重啟後清空，多個實例之間不共享。

## 負向檢查

| 輸入 | 結果 | 證據 |
|------|------|------|
| REST 登入帶錯票 | 401，不建立玩家 | `tests/lobby.spec.ts` SSO-02 |
| WebSocket 登入帶錯票（竄改、過期、給別款遊戲、簽發者不符、帳號格式不符、非 JWT 字串） | `ERROR LOBBY_TICKET_INVALID`，訊息寫明原因，不建立玩家 | `tests/lobby.spec.ts` SSO-03 |
| 給 `memory` 的真票證 | 「票證不是給這款遊戲的」 | 上表步驟 10 |
| 竄改 `sub` | 「票證簽章無效」 | 上表步驟 11 |
| 過期票證 | 登入頁顯示原因，不建立玩家 | `tests/lobby-ui.spec.ts` SSO-UI-03 |
| 連不上大廳 | 大廳按鈕停用，Google 登入仍可用 | `tests/lobby-ui.spec.ts` SSO-UI-04 |
| Hub log | 不含票證 | `tests/lobby.spec.ts` SSO-05 |

自動測試用 `tests/support/lobby.ts` 的假大廳（只提供 JWKS，用同一把私鑰簽票）。執行：`BLACKJACK_SERVER_DIR=<love-letter-server 路徑> npx playwright test`。

## 設定

| 變數 | 用在 | 預設 |
|------|------|------|
| `LOBBY_ORIGIN` | Game Hub，驗票的 issuer 與 JWKS 來源 | `https://game.yanchen.app` |
| `VITE_LOBBY_ORIGIN` | 前端，載入大廳 SDK `/sdk/yc-game-auth.js` | `https://game.yanchen.app` |

票證 `aud` 固定為 `blackjack`（`src/lobby.ts` 的 `LOBBY_GAME_ID`），必須和大廳 `games.json` 的遊戲 id 相同。

## 正式上線前要做

1. love-letter-server：`yanchen184/fix-blackjack-hub` 與 `yanchen184/blackjack-lobby-sso` 目前只在本機。推上去之前要先確認 Railway 的 PR 預覽環境不會連到正式 Firebase，再合併、部署，並在 Railway 設 `LOBBY_ORIGIN`。
2. 前端：部署到 `*.yanchen.app` 的子網域。`github.io` 讀不到大廳的 session cookie，也不在大廳 CORS 允許清單內，大廳按鈕在那裡不會出現帳號。
3. game-lobby：`games.json` 的 `blackjack` 項目要填 `url`、`origins`（前端正式網址，例如 `https://blackjack.yanchen.app`）並改成 `live`，再部署大廳。沒有 `origins`，大廳不發 `aud=blackjack` 的票證。
4. love-letter-server 合併時要包含 `bd7eedb`（票證只能登入一次）。

## 未驗證

- 正式大廳 `game.yanchen.app` 與跨子網域 cookie：只在本機 `localhost` 驗過。
- Railway 部署：後端沒有推送。
- 真實 Google 登入：測試以替身取代 Firebase 驗證；大廳登入與 Google 登入共存只在替身下驗過。
- 直接開 21 點網址不會在大廳 `plays` 留下紀錄；要不要記錄由大廳決定。
- 大廳帳號與 Google 帳號是兩個獨立的 21 點玩家，餘額不會合併。
