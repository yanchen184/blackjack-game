# delivery

## Purpose

前端建置與部署，以及安全的測試方式。程式基準為本分支的前端，以及 `love-letter-server` 分支 `yanchen184/fix-blackjack-hub`。本檔描述目前行為；名稱以「缺口」開頭的需求是已知錯誤，不是目標，修正時應改寫。

## Requirements

### Requirement: 前端建置
前端 SHALL 可完成正式建置。

#### Scenario: 建置（指令檢查）
- **WHEN** 執行 `npm run build`
- **THEN** 建置成功

### Requirement: 部署條件
前端 SHALL 只在 push 到 main／master 或手動觸發 workflow 時部署到 GitHub Pages。

#### Scenario: 只開 PR（設定檔檢查）
- **WHEN** 開 PR 而沒有合併
- **THEN** 不觸發部署

### Requirement: 測試不接觸正式資料
自動測試 SHALL 只連本機後端與本機假資料庫。

#### Scenario: 後端連外（測試支援檔）
- **WHEN** 測試中的後端要以 fetch 連到非本機位址
- **THEN** 連線被擋下

### Requirement: 缺口：沒有可用的線上版
目前前端與後端的網址 SHALL 都回 404。

#### Scenario: 開啟網址（2026-12-05 檢查）
- **WHEN** 開啟 GitHub Pages 網址與後端 `/health`
- **THEN** 兩者都回 404

### Requirement: 缺口：部署前沒有檢查
部署流程目前 SHALL 只安裝與建置，不執行 lint 或測試。

#### Scenario: lint 與測試（設定檔檢查）
- **WHEN** 查看 `.github/workflows/deploy.yml`
- **THEN** 沒有執行 `npm run lint` 或 `npm test` 的步驟；目前 lint 沒有錯誤，但之後出錯也不會擋下部署

## Evidence and limits

| 條件 | 證據 | 狀態 |
|---|---|---|
| 前端建置 | `npm run build` | 通過 |
| 部署條件 | `.github/workflows/deploy.yml` | 只讀設定，未觸發 |
| 測試隔離 | `tests/support/` | 測試都在此設定下執行；未另測擋下連線 |
| 線上版 | `curl` | 404 |
| lint | `npm run lint` | 通過，0 個錯誤 |

讀碼得出、未實測：

- Railway 的部署狀態沒有查。
