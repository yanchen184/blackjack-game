# account

## Purpose

登入、餘額與戰績。測試替換了 Google 登入與 Firebase token 驗證，資料寫入本機的假資料庫。程式基準為本分支的前端，以及 `love-letter-server` 分支 `yanchen184/fix-blackjack-hub`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 登入
後端 SHALL 拒絕無效 token，並給新玩家 1000 元。

#### Scenario: 新玩家（ACCT-01）
- **WHEN** 以有效 token 第一次登入
- **THEN** 餘額為 1000 並存入資料庫；無效 token 登入失敗

### Requirement: 餘額與戰績同步
結算後 SHALL 儲存餘額與戰績，重新登入時讀回。

#### Scenario: 贏一局（ACCT-02）
- **WHEN** 以 1000 元贏 10 元後重新登入
- **THEN** 餘額為 1010，總場次 1、勝場 1、敗場 0、平手 0

### Requirement: 戰績分類
每局 SHALL 依結果計入勝、敗或平手；blackjack 另計 blackjack 場次，並記錄單局最大贏額。

#### Scenario: 各種結果（ACCT-07）
- **WHEN** 以 10 元依序平手、贏、爆牌；另在空的資料庫以 10 元拿到 blackjack
- **THEN** 前者總場次 3、勝 1、敗 1、平手 1、最大贏額 10；後者總場次 1、勝 1、blackjack 1、最大贏額 15

### Requirement: 登入後進入大廳
登入回應 SHALL 包含戰績，登入後 SHALL 顯示大廳。

#### Scenario: 正常登入（UI-01）
- **WHEN** 登入成功
- **THEN** 大廳顯示餘額與戰績

### Requirement: 登入失敗提示
Google 登入失敗時 SHALL 留在登入頁並顯示「Google 登入失敗」，可再按登入。

#### Scenario: 登入失敗（UI-03）
- **WHEN** Google 登入回傳錯誤
- **THEN** 顯示「Google 登入失敗」，登入按鈕可再按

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
資料庫讀取失敗時 SHALL 拒絕登入，不給預設餘額。

#### Scenario: 資料庫中斷（ACCT-06）
- **WHEN** 資料庫回 503 時登入
- **THEN** 登入失敗，原餘額不變

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ACCT-01～ACCT-08 | `tests/protocol.spec.ts` | 通過 |
| UI-01、UI-03 | `tests/ui.spec.ts` | 通過 |

讀碼得出、未實測：

- 後端讀寫資料庫沒有帶認證；正式資料庫的規則沒有查。
- 重新整理後會回到登入頁。
- 登出不會離開房間，也不會關閉連線。
- 結算時先讀戰績再寫回，同一帳號同時有兩筆結算時可能少算一局；同帳號只能在一個房間（ROOM-12），未測是否還會發生。
