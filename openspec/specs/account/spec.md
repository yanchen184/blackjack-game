# account

## Purpose

登入、餘額與戰績。測試替換了 Google 登入與 Firebase token 驗證，資料寫入本機的假資料庫。程式基準為前端 `d99d63a`、後端 `love-letter-server` `aeb2566`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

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

### Requirement: 缺口：登入後畫面空白
後端登入回應沒有戰績欄位，前端目前 SHALL 在登入後整頁空白。

#### Scenario: 正常登入（GAP-14）
- **WHEN** 登入成功並進入大廳
- **THEN** 讀取 `totalGames` 失敗，整頁空白

### Requirement: 缺口：可改寫他人餘額
WebSocket 登入不驗證身分，目前 SHALL 採用客戶端送來的玩家 ID 與餘額。

#### Scenario: 冒用 ID（GAP-07）
- **WHEN** 以他人的 ID 與 500000 元登入，並贏 10 元
- **THEN** 他人的餘額被存成 500010

### Requirement: 缺口：字串下注使餘額錯誤
下注沒有檢查型別，字串下注獲勝後餘額目前 SHALL 變成字串相接。

#### Scenario: 下注 "100"（GAP-08）
- **WHEN** 以 1000 元下注字串 `"100"` 並獲勝
- **THEN** 餘額變成 `"1000100"`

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
| ACCT-01、ACCT-02 | `tests/protocol.spec.ts` | 通過 |
| GAP-02、GAP-07、GAP-08 | `tests/protocol.spec.ts` | 缺口已重現 |
| GAP-14、GAP-16 | `tests/ui.spec.ts` | 缺口已重現 |

讀碼得出、未實測：

- 登入時讀取資料庫失敗會給 1000 元，之後結算可能覆蓋真實餘額。
- 後端讀寫資料庫沒有帶認證；正式資料庫的規則沒有查。
- 重新整理後會回到登入頁。
- 登出不會離開房間，也不會關閉連線。
