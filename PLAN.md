# Blackjack 遊戲 - Google 登入 + 餘額同步計劃

## 目標
讓玩家可以使用 Google 帳號登入，餘額跨裝置同步保存到 Firebase。

## 現狀問題
1. 每次登入都生成新的 playerId（包含時間戳），無法找回舊帳號
2. 遊戲結束時餘額只在記憶體中更新，沒有保存到 Firebase
3. 沒有真正的帳號認證系統

## 技術方案

### Firebase 專案
- **使用現有專案**: `game-hub-d2bbf`
- **Database URL**: `https://game-hub-d2bbf-default-rtdb.asia-southeast1.firebasedatabase.app`
- **需要啟用**: Firebase Authentication (Google 登入)

### 架構變更

```
前端 (React)
├── firebase.ts          # Firebase 初始化 + Auth
├── AuthContext.tsx      # 認證狀態管理
├── pages/LoginPage.tsx  # 改用 Google 登入按鈕
└── hooks/useWebSocket.ts # 傳送 Firebase UID

後端 (Node.js)
└── server.js
    ├── 驗證 Firebase ID Token
    ├── 用 UID 作為 playerId
    └── 遊戲結束時保存餘額到 Firebase
```

## 實施步驟

### Phase 1: Firebase 設定 (手動)
1. 前往 Firebase Console: https://console.firebase.google.com/project/game-hub-d2bbf
2. 啟用 Authentication → Sign-in method → Google
3. 取得 Web App 配置 (apiKey, authDomain 等)

### Phase 2: 前端修改

#### 2.1 安裝 Firebase SDK
```bash
npm install firebase
```

#### 2.2 建立 firebase.ts
```typescript
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';

const firebaseConfig = {
  apiKey: "...",
  authDomain: "game-hub-d2bbf.firebaseapp.com",
  databaseURL: "https://game-hub-d2bbf-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "game-hub-d2bbf",
  // ...
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
```

#### 2.3 建立 AuthContext.tsx
- 管理認證狀態 (user, loading)
- 提供 signInWithGoogle(), signOutUser() 函數
- 監聽 onAuthStateChanged

#### 2.4 修改 LoginPage.tsx
- 移除名字輸入欄
- 加入 "使用 Google 登入" 按鈕
- 登入成功後取得 user.uid, user.displayName

#### 2.5 修改 api.ts
- loginPlayer() 改為傳送 Firebase ID Token
- 後端驗證 token 後回傳/建立玩家資料

### Phase 3: 後端修改

#### 3.1 修改登入 API
```javascript
// /api/blackjack/login
// 接收 { idToken } 而非 { playerName }
// 用 Firebase Admin SDK 驗證 token
// 用 uid 作為 playerId (固定不變)
```

#### 3.2 安裝 Firebase Admin SDK
```bash
npm install firebase-admin
```

#### 3.3 餘額同步
在 `GAME_RESULT` 處理完後：
```javascript
// 保存玩家餘額到 Firebase
await firebase.updatePlayerBalance(playerId, newBalance);
```

### Phase 4: 資料庫結構

```
Firebase Realtime Database
└── blackjack-players/
    └── {uid}/
        ├── name: "陳彥彤"
        ├── balance: 1500
        ├── stats: { wins: 10, losses: 5, ... }
        ├── createdAt: "2026-02-24T..."
        └── lastSeen: "2026-02-24T..."
```

## 預估時間
- Phase 1: 10 分鐘 (手動設定)
- Phase 2: 30 分鐘 (前端)
- Phase 3: 20 分鐘 (後端)
- 測試: 15 分鐘

## 注意事項
1. 需要 Firebase Console 手動啟用 Google 登入
2. 需要將 GitHub Pages domain 加入 Firebase 授權網域
3. 後端需要重新部署到 Railway
