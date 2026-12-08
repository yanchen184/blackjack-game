# account

## Purpose

登入、餘額與戰績。玩家資料存在 Durable Object 儲存（`worker/players.js`）。測試以測試模式的 `wrangler dev` 執行，以 `test-` 開頭的 token 替換 Firebase token 驗證，資料寫入本機的 Durable Object 儲存。程式基準為本 repo 的前端（`src/`）與 Cloudflare Worker 後端（`worker/`）。大廳帳號的自動測試以假大廳簽票，本機真實大廳的流程見 `docs/lobby-sso.md`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 登入
後端 SHALL 拒絕無效 token，並給新玩家 1000 元。

#### Scenario: 新玩家（ACCT-01）
- **WHEN** 以有效 token 第一次登入
- **THEN** 餘額為 1000 並存入玩家資料；無效 token 登入失敗

### Requirement: 餘額與戰績同步
結算後 SHALL 儲存餘額與戰績，重新登入時讀回。

#### Scenario: 贏一局（ACCT-02）
- **WHEN** 以 1000 元贏 10 元後重新登入
- **THEN** 餘額為 1010，總場次 1、勝場 1、敗場 0、平手 0

### Requirement: 戰績分類
每局 SHALL 依結果計入勝、敗或平手；blackjack 另計 blackjack 場次，並記錄單局最大贏額。

#### Scenario: 各種結果（ACCT-07）
- **WHEN** 以 10 元依序平手、贏、爆牌；另在清空的玩家資料以 10 元拿到 blackjack
- **THEN** 前者總場次 3、勝 1、敗 1、平手 1、最大贏額 10；後者總場次 1、勝 1、blackjack 1、最大贏額 15

### Requirement: 登入後進入大廳
登入回應 SHALL 包含戰績，登入後 SHALL 顯示大廳。

#### Scenario: 正常登入（UI-01）
- **WHEN** 登入成功
- **THEN** 大廳顯示餘額與戰績

### Requirement: 遊戲內只有大廳登入
登入頁 SHALL 只提供遊戲王大廳帳號登入，不顯示 Google 登入。後端仍接受 Firebase ID token，只供既有帳號的 API 登入。

#### Scenario: 登入頁（SSO-UI-05）
- **WHEN** 大廳已登入時打開登入頁
- **THEN** 有「以大廳帳號「<名稱>」進入」按鈕，頁面沒有「Google」字樣

### Requirement: 身分與餘額由後端決定
WebSocket 登入 SHALL 只採用登入 token；玩家 ID 與餘額由後端查出。

#### Scenario: 冒用 ID 與餘額（ACCT-03）
- **WHEN** 登入時另外送出他人的 ID 與 500000 元
- **THEN** 以 token 的身分登入，他人的餘額不變

#### Scenario: 沒有有效 token（ACCT-04）
- **WHEN** 不帶 token 或 token 無效
- **THEN** 登入失敗，不能進入遊戲

#### Scenario: log（ACCT-05）
- **WHEN** 玩家登入
- **THEN** log 不含 token

### Requirement: 同帳號只有一個連線
同一帳號再次登入時，新連線 SHALL 接手原座位，登入回應帶回該房間；舊連線關閉時 SHALL 不影響新連線。

#### Scenario: 再次登入（ACCT-08）
- **WHEN** 兩人牌局中，第一位從新連線登入後關閉舊連線，再從新連線停牌
- **THEN** 登入回應含原房間，輪到第二位，結算時兩人都在

### Requirement: 讀不到餘額時不能登入
玩家資料讀取失敗時 SHALL 拒絕登入，不給預設餘額。

#### Scenario: 儲存中斷（ACCT-06）
- **WHEN** 以測試端點 `/__test/storage` 讓玩家資料儲存不可用時登入
- **THEN** 登入失敗，原餘額不變

### Requirement: 遊戲王大廳帳號登入
REST 與 WebSocket 登入 SHALL 接受遊戲王大廳發給 `blackjack` 的 ES256 票證；玩家 ID 由後端從票證的 `sub` 取得，為 `lobby-<大廳帳號 ID>`。票證無效時 SHALL 拒絕登入、不建立玩家，並回傳原因。每張票證 SHALL 只能登入一次：有 `jti` 時以 `jti` 為一次性編號，沒有時以 payload 雜湊；已用編號存在 Durable Object 儲存，保留到票證過期後 30 秒。

#### Scenario: 新的大廳帳號（SSO-01）
- **WHEN** 以有效票證第一次登入
- **THEN** 玩家 ID 為 `lobby-<sub>`，名稱取自票證，餘額 1000 並存入玩家資料

#### Scenario: REST 登入（SSO-02）
- **WHEN** 以有效票證呼叫 `POST /api/blackjack/login`；另以錯票呼叫
- **THEN** 前者回玩家資料；後者回 401

#### Scenario: 錯票（SSO-03）
- **WHEN** WebSocket 登入帶竄改、過期、給其他遊戲、簽發者不符、帳號格式不符或非 JWT 的票證
- **THEN** 回 `ERROR`，`code` 為 `LOBBY_TICKET_INVALID`，訊息寫明原因，不建立玩家

#### Scenario: 與 Google 玩家同桌（SSO-04）
- **WHEN** 大廳玩家與 Google 玩家同桌打完一局
- **THEN** 餘額與戰績寫回各自的玩家資料

#### Scenario: log（SSO-05）
- **WHEN** 以票證登入
- **THEN** log 不含票證

#### Scenario: 票證重放（SSO-06）
- **WHEN** 同一張票證第二次用於 REST 或 WebSocket 登入，包括沒有 `jti` 的票證
- **THEN** REST 回 401、WebSocket 回 `LOBBY_TICKET_INVALID`，訊息為「票證已使用過」；新簽的票證仍可登入

### Requirement: 登入頁的大廳入口
登入頁 SHALL 依大廳 session 顯示入口：已登入時以大廳帳號名稱進入，未登入時轉到大廳登入頁並帶回目前網址，連不上大廳時停用大廳按鈕並提供重試。登入失敗時 SHALL 顯示「大廳帳號登入失敗：<原因>」。

#### Scenario: 已登入大廳（SSO-UI-01）
- **WHEN** 大廳已登入，按「以大廳帳號「<名稱>」進入」，玩完一局後登出
- **THEN** 以大廳帳號進入大廳，餘額寫入，登出後回登入頁

#### Scenario: 未登入大廳（SSO-UI-02）
- **WHEN** 大廳未登入，按「用遊戲王大廳帳號登入」
- **THEN** 轉到大廳 `/login`，`return` 為目前網址

#### Scenario: 票證過期（SSO-UI-03）
- **WHEN** 大廳給的票證已過期
- **THEN** 登入頁顯示原因，不建立玩家

#### Scenario: 連不上大廳（SSO-UI-04）
- **WHEN** 大廳 SDK 載入失敗
- **THEN** 大廳按鈕顯示「連不上遊戲王大廳」並停用，「重試」可按

### Requirement: 登出
登出 SHALL 清除前端的玩家狀態，關閉目前的 WebSocket 連線並重連成未登入連線，再登出大廳 session，回到登入頁。

#### Scenario: 大廳帳號登出（SSO-UI-01）
- **WHEN** 大廳帳號在大廳按登出
- **THEN** 回到登入頁，大廳 `/api/session` 回 `user: null`

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ACCT-01～ACCT-08 | `tests/protocol.spec.ts` | 通過 |
| UI-01 | `tests/ui.spec.ts` | 通過 |
| SSO-01～SSO-06 | `tests/lobby.spec.ts` | 通過 |
| SSO-UI-01～SSO-UI-05 | `tests/lobby-ui.spec.ts` | 通過 |
| 本機真實大廳的完整流程 | `docs/lobby-sso.md` | 通過 |

讀碼得出、未實測：

- 原 Firebase Realtime Database 的 Google 玩家餘額沒有搬到 Durable Object；Google 玩家在新後端從 1000 元開始。
- 重新整理後會回到登入頁。
- 登出按鈕只在大廳；牌局中的座位在連線關閉後依斷線規則保留。
- 正式大廳 `game.yanchen.app` 與跨子網域 cookie 沒有驗過；前端放在 `github.io` 時讀不到大廳 session。
- 結算時先讀戰績再寫回，同一帳號同時有兩筆結算時可能少算一局；同帳號只能在一個房間（ROOM-12），未測是否還會發生。
