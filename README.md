# 21 點（Blackjack）

多人 21 點：以遊戲王大廳（game.yanchen.app）帳號登入，最多 5 人同桌對莊家。

![手機版牌桌](docs/screenshots/polish/390-5-my-turn.png)

```
瀏覽器 ──HTTPS/WSS──> blackjack.yanchen.app（Cloudflare Worker）
                        ├─ dist/ 靜態前端
                        └─ /api/blackjack/*、/ws/blackjack、/health ─> Durable Object BlackjackHub
```

## 東西放哪

| 路徑 | 內容 |
|------|------|
| `src/` | React 前端 |
| `worker/index.js` | Worker 入口，分流 API／WebSocket 與靜態資產 |
| `worker/hub.js` | Durable Object `BlackjackHub`：房間、輪次、結算、登入 |
| `worker/game/` | 牌組與單局規則 |
| `worker/auth/` | 大廳票證（ES256）與 Firebase ID token（RS256）驗證；前端只送大廳票證 |
| `worker/players.js` | 玩家餘額與戰績（Durable Object 儲存） |
| `wrangler.toml` | Worker、自訂網域、Durable Object 設定 |
| `tests/` | Playwright 測試；`tests/support/worker-server.mjs` 啟動測試模式的 `wrangler dev` |
| `scripts/simulate.mjs` | 機器人自我對局：`node scripts/simulate.mjs` 印出期望值、blackjack 率等指標 |
| `docs/acceptance.md` | 驗收清單：規則矩陣、自我對局指標與通過範圍、截圖檢查 |
| `docs/screenshots/polish/` | 1440 與 390 寬一整局的各階段截圖（`tests/screens.spec.ts` 產生） |
| `openspec/specs/` | 現況規格 |
| `docs/lobby-sso.md` | 大廳帳號登入的流程與實測紀錄 |

## 本機開發

1. 安裝：`npm ci`
2. 建置前端：`npm run build`
3. 啟動 Worker（前端與後端同一個網址）：`npm run dev:worker`，開 `http://localhost:8787/`；8787 被占用時用 `npm run dev:worker -- --port 8797`

## 測試

```bash
npm run lint
npm run build
npx playwright install chromium
npx playwright test
```

測試會自己啟動 Vite 與測試模式的 `wrangler dev`（`TEST_MODE=1`、本機假大廳、資料在 `.wrangler/test/`）。埠被占用時用環境變數換：

| 變數 | 預設 |
|------|------|
| `BLACKJACK_WEB_PORT` | `5293` |
| `BLACKJACK_HUB_PORT` | `8791` |
| `BLACKJACK_LOBBY_PORT` | `BLACKJACK_HUB_PORT + 1` |

## 部署

合併到 `master` 後，`.github/workflows/deploy.yml` 跑完 lint、建置、測試，再 `wrangler deploy`，並檢查線上首頁與 `/health`。

| 設定 | 位置 |
|------|------|
| `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID` | GitHub repo secrets |
| `LOBBY_ORIGIN`、`FIREBASE_PROJECT_ID` | `wrangler.toml` 的 `[vars]` |
| 自訂網域 `blackjack.yanchen.app` | `wrangler.toml` 的 `routes` |

手動部署：`npx wrangler login` 後執行 `npm run deploy`。

## 正式站驗收

```bash
node scripts/prod-accept.mjs card     # 從 game.yanchen.app 卡片進入
node scripts/prod-accept.mjs direct   # 從 blackjack.yanchen.app 首頁進入
```

兩個大廳帳號（桌機 1440、手機 390）同桌打一局再登出。截圖與 `report.json` 存在 `artifacts/prod/<模式>-<run>/`，帳密存在 `artifacts/prod/accounts.json`。這兩個路徑都不進 git。
