# delivery

## Purpose

建置、測試與部署，以及安全的測試方式。程式基準為本 repo 的前端（`src/`）與 Cloudflare Worker 後端（`worker/`）。前端與後端由同一個 Worker 部署在 `https://blackjack.yanchen.app`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 前端建置
前端 SHALL 可完成正式建置，輸出到 `dist/`，以根路徑 `/` 提供。

#### Scenario: 建置（指令檢查）
- **WHEN** 執行 `npm run build`
- **THEN** 建置成功

### Requirement: 同網域部署
Worker SHALL 以 `dist/` 為靜態資產，並把 `/health`、`/ws/blackjack`、`/api/blackjack/*` 交給名為 `blackjack` 的 Durable Object `BlackjackHub`；前端未設定 `VITE_API_URL`、`VITE_WS_URL` 時連到目前網址的同網域。

#### Scenario: 路由（設定檔檢查）
- **WHEN** 查看 `wrangler.toml`、`worker/index.js`、`src/api.ts`、`src/hooks/useWebSocket.ts`
- **THEN** 自訂網域為 `blackjack.yanchen.app`，`run_worker_first` 含 `/api/*`、`/ws/*`、`/health`，其餘路徑走靜態資產並以 `index.html` 作 SPA fallback

### Requirement: 部署前檢查
`.github/workflows/deploy.yml` SHALL 在 PR 與 push 到 master 時執行 lint、建置與 Playwright 測試；只有 push 到 master（或手動觸發於 master）且測試通過時才以 `wrangler deploy` 部署，部署後檢查線上首頁載入本次建置的資產且 `/health` 回 `running`。

#### Scenario: 只開 PR（設定檔檢查）
- **WHEN** 開 PR 而沒有合併
- **THEN** 只執行 test job，不執行 deploy job

#### Scenario: 合併到 master（設定檔檢查）
- **WHEN** push 到 master
- **THEN** test job 通過後 deploy job 以 repo secret `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` 部署並驗證線上版

### Requirement: 測試不接觸正式資料
自動測試 SHALL 只連本機的測試模式 `wrangler dev`（`tests/support/worker-server.mjs`），玩家資料寫入 `.wrangler/test/state` 的本機 Durable Object 儲存，大廳票證由本機假大廳簽發。`/__test/*` 端點只在 `TEST_MODE=1` 時存在。

#### Scenario: 測試模式端點（設定檔檢查）
- **WHEN** 查看 `worker/index.js` 與 `wrangler.toml`
- **THEN** `/__test/*` 只在 `TEST_MODE` 為 `1` 時轉給 Game Hub，否則回 404；`wrangler.toml` 沒有設定 `TEST_MODE`

### Requirement: 正式站驗收
`scripts/prod-accept.mjs` SHALL 用 Playwright 對正式站（`https://game.yanchen.app` 大廳、`https://blackjack.yanchen.app` 遊戲）開兩個瀏覽器 context：桌機 1440 與手機 390 各用一個大廳帳號，引擎由 `BROWSER`（`chromium`、`firefox`、`webkit`）指定。帳號依序從 `LIVE_ACCOUNTS_FILE`、`artifacts/prod/accounts.json` 讀。腳本跑完的流程是：登入 → 進遊戲並核對身分、檢查 `#root` 有內容 → 兩人各自開房打完一局 → 同桌各下注 $10 打完一局 → 核對結算後的餘額 → 登出並確認 `/api/session` 回 `user: null`。每一步都截圖到 `artifacts/prod/<模式>-<引擎>-<run>/`。`direct` 模式從遊戲首頁的「用遊戲王大廳帳號登入」進入，`card` 模式從大廳卡片的「開始遊戲」進入。

#### Scenario: 從大廳卡片進入（正式站實測）
- **WHEN** 執行 `node scripts/prod-accept.mjs card`
- **THEN** 兩個帳號都以大廳名稱進入 21 點，各自打完一局、再同桌打完一局，餘額依結算增減，兩人登出後大廳 session 為空，console error 與失敗請求都是 0，`report.json` 的 `ok` 為 `true`

### Requirement: 正式站驗收紀錄
`scripts/prod-accept.mjs` SHALL 全程記錄 console error、失敗的請求與 ≥400 的回應，有任何一筆就把 `ok` 設為 `false`。截圖 SHALL 遮蓋名稱與結算列；`report.json` SHALL 把名稱換成 `<a>`、`<b>`，不記 email。

#### Scenario: 紀錄不含帳號
- **WHEN** 三個引擎各跑一次 `node scripts/prod-accept.mjs card`
- **THEN** `report.json` 只出現 `<a>`、`<b>`，不含帳號名稱或 email，`console` 與 `failedRequests` 都是空陣列

### Requirement: 驗收與宣傳影片
`scripts/video/record.mjs` SHALL 用 Playwright 在正式站錄兩個大廳帳號（桌機 1440、手機 390）從大廳登入、點 21 點卡片入座、開房加入、下注、行動到結算，並遮蓋 email 與密碼欄位、把畫面上的大廳顯示名稱換成「玩家 A」「玩家 B」；帳號從 `ACCOUNTS_FILE` 讀。`scripts/video/compose.mjs` SHALL 把兩段錄影並排成 1920x1080，產出驗收影片與宣傳影片。成品放在 `public/media/`，由同一個 Worker 以 `/media/*.mp4` 提供；`/media/*` 先進 Worker（`worker/media.js`），帶 `Range` 時回 206 與 `Content-Range`，超出範圍回 416，讓 iOS Safari 能播放。

#### Scenario: 正式站錄影（實測）
- **WHEN** 執行 `node scripts/video/record.mjs artifacts/video/run-1220` 再執行 `node scripts/video/compose.mjs artifacts/video/run-1220`
- **THEN** `events.json` 的 `ok` 為 `true`，輸出 60.0 秒的 `acceptance.mp4` 與 53.9 秒的 `promo.mp4`

#### Scenario: 影片部分下載（`tests/media.spec.ts`）
- **WHEN** 以 `Range: bytes=0-1023`、`bytes=<size-10>-`、`bytes=-500` 請求 `/media/blackjack-promo.mp4`
- **THEN** 回 206 與對應的 `Content-Range`；`bytes=<size>-` 回 416；不帶 `Range` 回 200 整檔且 `Accept-Ranges: bytes`

### Requirement: 缺口：牌桌只存在記憶體
房間與連線 SHALL 目前只存在 Durable Object 記憶體；玩家餘額、戰績與已用票證存在 Durable Object 儲存。

#### Scenario: Game Hub 重啟（讀碼）
- **WHEN** Durable Object 重新建立後玩家重連
- **THEN** 原牌桌不在 `rooms` 中，玩家回到大廳；玩家資料仍從儲存讀出

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| 前端建置 | `npm run build` | 通過 |
| lint | `npm run lint` | 通過，0 個錯誤 |
| 路由與同網域 | `wrangler.toml`、`worker/index.js` | 讀設定 |
| 部署前檢查 | `.github/workflows/deploy.yml` | 讀設定 |
| 測試隔離 | `tests/support/` | 53 支 Playwright 測試在此設定下通過 |
| 正式站驗收（遊戲首頁進入） | `artifacts/prod/direct-pnibv/`（房間 BU2NMH） | 2026-12-08 通過 |
| 正式站驗收（大廳卡片進入，三引擎） | `docs/screenshots/prod-2026-12-20/{chromium,firefox,webkit}-report.json`，各 3 局、console error 0、失敗請求 0 | 2026-12-20 通過 |
| 驗收與宣傳影片 | `artifacts/video/run-1220/`、`public/media/` | 2026-12-20 錄製 |

讀碼得出、未實測：

- Durable Object 被逐出記憶體時，進行中的牌桌會消失。
