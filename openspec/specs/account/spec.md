# account

## Purpose

登入、餘額與戰績。測試替換了 Google 登入與 Firebase token 驗證，資料寫入本機的假資料庫。程式基準為本分支的前端，以及 `love-letter-server` 分支 `yanchen184/fix-blackjack-hub`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 登入
後端 SHALL 拒絕無效 token，並給新玩家 1000 元。

#### Scenario: 新玩家（ACCT-01）
- **WHEN** 以有效 token 第一次登入
- **THEN** 餘額為 1000 並存入資料庫；無效 token 登入失敗

### Requirement: 餘額同步
結算後 SHALL 儲存餘額，重新登入時讀回。

#### Scenario: 贏一局（ACCT-02）
- **WHEN** 以 1000 元贏 10 元後重新登入
- **THEN** 餘額為 1010

### Requirement: 登入後進入大廳
登入回應 SHALL 包含戰績，登入後 SHALL 顯示大廳。

#### Scenario: 正常登入（UI-01）
- **WHEN** 登入成功
- **THEN** 大廳顯示餘額與戰績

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

### Requirement: 讀不到餘額時不能登入
資料庫讀取失敗時 SHALL 拒絕登入，不給預設餘額。

#### Scenario: 資料庫中斷（ACCT-06）
- **WHEN** 資料庫回 503 時登入
- **THEN** 登入失敗，原餘額不變

### Requirement: 缺口：勝場不增加
結算後目前 SHALL 只增加總場次。

#### Scenario: 贏一局（GAP-02）
- **WHEN** 玩家贏一局
- **THEN** 總場次為 1，勝場為 0

### Requirement: 缺口：登入失敗沒有提示
Google 登入失敗時，畫面目前 SHALL 不顯示錯誤。

#### Scenario: 登入失敗（GAP-16）
- **WHEN** Google 登入回傳錯誤
- **THEN** 回到登入頁，沒有錯誤訊息

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| ACCT-01～ACCT-06 | `tests/protocol.spec.ts` | 通過 |
| GAP-02 | `tests/protocol.spec.ts` | 缺口已重現 |
| UI-01 | `tests/ui.spec.ts` | 通過 |
| GAP-16 | `tests/ui.spec.ts` | 缺口已重現 |

讀碼得出、未實測：

- 同一帳號開多個連線時，較晚存入的餘額會覆蓋較早的；關閉舊連線會清掉新連線的登記。
- 後端讀寫資料庫沒有帶認證；正式資料庫的規則沒有查。
- 重新整理後會回到登入頁。
- 登出不會離開房間，也不會關閉連線。
