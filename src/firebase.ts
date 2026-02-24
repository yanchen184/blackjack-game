/**
 * Firebase Configuration
 * 用於 Google 登入認證
 */

import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User
} from 'firebase/auth';

// Firebase 配置
// 注意：這些是公開的 Firebase 配置，不是 API 密鑰
const firebaseConfig = {
  apiKey: "AIzaSyB6WEsN97xZ8lXYJzJpkA3BZzLqJKnYYKs",
  authDomain: "game-hub-d2bbf.firebaseapp.com",
  databaseURL: "https://game-hub-d2bbf-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "game-hub-d2bbf",
  storageBucket: "game-hub-d2bbf.firebasestorage.app",
  messagingSenderId: "1030331107877",
  appId: "1:1030331107877:web:f9e2a0c8d5c8f0a0d8e8f0"
};

// 初始化 Firebase
const app = initializeApp(firebaseConfig);

// 初始化 Auth
export const auth = getAuth(app);

// Google Provider
const googleProvider = new GoogleAuthProvider();

/**
 * 使用 Google 登入
 * @returns Promise<User> Firebase User 物件
 */
export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

/**
 * 登出
 */
export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * 取得當前用戶的 ID Token
 * 用於後端驗證
 */
export async function getIdToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

/**
 * 監聽認證狀態變化
 */
export function onAuthChange(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export type { User };
