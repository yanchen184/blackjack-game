/**
 * AuthContext - Firebase 認證狀態管理
 */

import { createContext, useContext, useState, useEffect, useCallback, type ReactNode } from 'react';
import { signInWithGoogle, signOutUser, onAuthChange, getIdToken, type User } from '../firebase';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  error: string | null;
  signIn: () => Promise<User | null>;
  signOut: () => Promise<void>;
  getToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextType | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // 監聽認證狀態變化
  useEffect(() => {
    console.log('[AuthContext] Setting up auth state listener');
    const unsubscribe = onAuthChange((firebaseUser) => {
      console.log('[AuthContext] Auth state changed:', firebaseUser?.email || 'null');
      setUser(firebaseUser);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Google 登入
  const signIn = useCallback(async (): Promise<User | null> => {
    try {
      setError(null);
      setLoading(true);
      console.log('[AuthContext] Starting Google sign-in');
      const firebaseUser = await signInWithGoogle();
      console.log('[AuthContext] Sign-in successful:', firebaseUser.email);
      return firebaseUser;
    } catch (err) {
      const message = err instanceof Error ? err.message : '登入失敗';
      console.error('[AuthContext] Sign-in error:', message);
      setError(message);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  // 登出
  const signOut = useCallback(async (): Promise<void> => {
    try {
      setError(null);
      console.log('[AuthContext] Signing out');
      await signOutUser();
      console.log('[AuthContext] Sign-out successful');
    } catch (err) {
      const message = err instanceof Error ? err.message : '登出失敗';
      console.error('[AuthContext] Sign-out error:', message);
      setError(message);
    }
  }, []);

  // 取得 ID Token
  const getToken = useCallback(async (): Promise<string | null> => {
    return getIdToken();
  }, []);

  const value: AuthContextType = {
    user,
    loading,
    error,
    signIn,
    signOut,
    getToken
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
