/**
 * Login Page - Google Sign-In
 * Version: 2.0.0
 */

import { useEffect, useState } from 'react';
import type { PlayerData } from '../types';
import { useAuth } from '../contexts/useAuth';
import { loginPlayerWithLobbyTicket, loginPlayerWithToken } from '../api';
import { goToLobbyLogin, lobbySession, lobbyTicket, type LobbyUser } from '../lobby';

export type LoginProvider = 'google' | 'lobby';

interface LoginPageProps {
  onLogin: (player: PlayerData, provider: LoginProvider) => void;
}

type LobbyState = { status: 'loading' } | { status: 'ready'; user: LobbyUser | null } | { status: 'error' };

export default function LoginPage({ onLogin }: LoginPageProps) {
  const { signIn, getToken } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lobby, setLobby] = useState<LobbyState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    lobbySession()
      .then((user) => active && setLobby({ status: 'ready', user }))
      .catch(() => active && setLobby({ status: 'error' }));
    return () => {
      active = false;
    };
  }, []);

  const handleLobby = async () => {
    if (lobby.status !== 'ready') return;
    setLoading(true);
    setError('');
    try {
      if (!lobby.user) {
        await goToLobbyLogin();
        return;
      }
      const player = await loginPlayerWithLobbyTicket(await lobbyTicket());
      onLogin(player, 'lobby');
    } catch (err) {
      console.error('[LoginPage] Lobby login error:', err);
      setError(err instanceof Error ? `大廳帳號登入失敗：${err.message}` : '大廳帳號登入失敗');
    } finally {
      setLoading(false);
    }
  };

  const lobbyLabel =
    lobby.status === 'loading' ? '讀取遊戲王大廳帳號…'
      : lobby.status === 'error' ? '連不上遊戲王大廳'
        : lobby.user ? `以大廳帳號「${lobby.user.name}」進入`
          : '用遊戲王大廳帳號登入';

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError('');

    try {
      // 1. Google 登入
      const user = await signIn();
      if (!user) {
        setError('Google 登入失敗');
        return;
      }

      console.log('[LoginPage] Google sign-in successful:', user.email);

      // 2. 取得 ID Token
      const idToken = await getToken();
      if (!idToken) {
        setError('無法取得認證 Token');
        return;
      }

      // 3. 呼叫後端登入 API
      const player = await loginPlayerWithToken(idToken);
      console.log('[LoginPage] Backend login successful:', player.id);

      onLogin(player, 'google');
    } catch (err) {
      console.error('[LoginPage] Login error:', err);
      setError(err instanceof Error ? err.message : '登入失敗');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-white mb-2">
            <span className="text-red-500">21點</span>
            <span className="text-amber-400 ml-2">Blackjack</span>
          </h1>
          <p className="text-slate-400">多人線上撲克牌遊戲</p>
        </div>

        {/* Login Card */}
        <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl p-8 shadow-xl border border-slate-700">
          <div className="text-center mb-6">
            <h2 className="text-xl font-semibold text-white mb-2">歡迎</h2>
            <p className="text-slate-400 text-sm">使用 Google 或遊戲王大廳帳號登入，餘額自動同步</p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded-lg text-red-400 text-sm">
              {error}
            </div>
          )}

          {/* Google Sign-In Button */}
          <button
            onClick={handleGoogleSignIn}
            disabled={loading}
            className="w-full py-3 px-4 bg-white hover:bg-gray-100 text-gray-800 font-medium rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg flex items-center justify-center gap-3"
          >
            {loading ? (
              <span className="flex items-center justify-center gap-2">
                <svg className="animate-spin h-5 w-5 text-gray-600" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                登入中...
              </span>
            ) : (
              <>
                {/* Google Logo SVG */}
                <svg width="20" height="20" viewBox="0 0 24 24">
                  <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                  <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                  <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                  <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                </svg>
                使用 Google 帳號登入
              </>
            )}
          </button>

          <div className="my-4 flex items-center gap-3 text-slate-500 text-xs">
            <span className="h-px flex-1 bg-slate-700" />
            或
            <span className="h-px flex-1 bg-slate-700" />
          </div>

          <button
            onClick={handleLobby}
            disabled={loading || lobby.status !== 'ready'}
            className="w-full py-3 px-4 bg-amber-500/10 hover:bg-amber-500/20 active:bg-amber-500/30 text-amber-300 font-medium rounded-lg border border-amber-500/40 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {lobbyLabel}
          </button>

          <p className="mt-4 text-center text-slate-500 text-xs">
            新玩家起始金額 1,000 元
          </p>
        </div>

        {/* Card decoration */}
        <div className="flex justify-center gap-2 mt-8 opacity-50">
          <span className="text-4xl">♠</span>
          <span className="text-4xl text-red-500">♥</span>
          <span className="text-4xl text-red-500">♦</span>
          <span className="text-4xl">♣</span>
        </div>
      </div>
    </div>
  );
}
