/**
 * 登入頁：只用遊戲王大廳帳號登入。
 */

import { useCallback, useEffect, useState } from 'react';
import type { PlayerData } from '../types';
import { loginPlayerWithLobbyTicket } from '../api';
import { goToLobbyLogin, lobbySession, lobbyTicket, type LobbyUser } from '../lobby';

interface LoginPageProps {
  onLogin: (player: PlayerData) => void;
}

type LobbyState = { status: 'loading' } | { status: 'ready'; user: LobbyUser | null } | { status: 'error' };

export default function LoginPage({ onLogin }: LoginPageProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lobby, setLobby] = useState<LobbyState>({ status: 'loading' });

  const readSession = useCallback(() => {
    let active = true;
    setLobby({ status: 'loading' });
    lobbySession()
      .then((user) => active && setLobby({ status: 'ready', user }))
      .catch(() => active && setLobby({ status: 'error' }));
    return () => {
      active = false;
    };
  }, []);

  useEffect(readSession, [readSession]);

  const handleLobby = async () => {
    if (lobby.status !== 'ready') return;
    setLoading(true);
    setError('');
    try {
      if (!lobby.user) {
        await goToLobbyLogin();
        return;
      }
      onLogin(await loginPlayerWithLobbyTicket(await lobbyTicket()));
    } catch (err) {
      console.error('[LoginPage] Lobby login error:', err);
      setError(err instanceof Error ? `大廳帳號登入失敗：${err.message}` : '大廳帳號登入失敗');
    } finally {
      setLoading(false);
    }
  };

  const label =
    loading ? '登入中…'
      : lobby.status === 'loading' ? '讀取遊戲王大廳帳號…'
        : lobby.status === 'error' ? '連不上遊戲王大廳'
          : lobby.user ? `以大廳帳號「${lobby.user.name}」進入`
            : '用遊戲王大廳帳號登入';

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <header className="text-center mb-8">
          <div className="flex justify-center gap-1.5 text-3xl mb-4" aria-hidden="true">
            <span className="text-slate-200">♠</span>
            <span className="text-red-500">♥</span>
            <span className="text-red-500">♦</span>
            <span className="text-slate-200">♣</span>
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-white">
            21 點
          </h1>
          <p className="mt-2 text-slate-400">多人線上牌桌，最多 5 人同桌</p>
        </header>

        <section className="bg-slate-800/60 backdrop-blur rounded-2xl p-6 shadow-xl border border-slate-700/70">
          {error && (
            <div role="alert" className="mb-4 p-3 bg-red-500/15 border border-red-500/40 rounded-lg text-red-300 text-sm">
              {error}
            </div>
          )}

          <button
            onClick={handleLobby}
            disabled={loading || lobby.status !== 'ready'}
            aria-busy={loading || lobby.status === 'loading'}
            className="w-full min-h-12 px-4 bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-900 font-semibold rounded-xl transition-[transform,background-color] duration-100 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed disabled:active:scale-100"
          >
            {label}
          </button>

          {lobby.status === 'error' && (
            <button
              onClick={readSession}
              className="mt-3 w-full min-h-11 text-amber-300 hover:text-amber-200 text-sm font-medium rounded-xl border border-slate-600 hover:border-slate-500 transition-colors"
            >
              重試
            </button>
          )}

          <p className="mt-4 text-center text-slate-400 text-xs leading-relaxed">
            與遊戲王大廳共用帳號，籌碼與戰績自動保存。<br />
            新玩家起始籌碼 $1,000
          </p>
        </section>
      </div>
    </main>
  );
}
