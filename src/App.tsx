/**
 * 21 點多人連線：登入 → 大廳 → 牌桌。
 */

import { useState, useCallback } from 'react';
import type { PlayerData, AppPage } from './types';
import { useWebSocket } from './hooks/useWebSocket';
import LoginPage from './pages/LoginPage';
import { lobbyLogout, lobbyTicket } from './lobby';
import LobbyPage from './pages/LobbyPage';
import GamePage from './pages/GamePage';

const VERSION = '2.2.0';

const lobbyCredentials = async () => ({ lobbyTicket: await lobbyTicket() });

function App() {
  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [page, setPage] = useState<Exclude<AppPage, 'game'>>('login');

  const {
    connected,
    loggedIn,
    room,
    rooms,
    results,
    nextRoundAt,
    disconnectedUntil,
    notice,
    balance,
    lastError,
    login,
    logout,
    createRoom,
    joinRoom,
    leaveRoom,
    getRooms,
    startBetting,
    placeBet,
    hit,
    stand,
    double,
    split,
    rebuy
  } = useWebSocket();

  const handleLogin = useCallback((playerData: PlayerData) => {
    setPlayer(playerData);
    login(playerData, lobbyCredentials);
    setPage('lobby');
  }, [login]);

  const handleLogout = useCallback(async () => {
    logout();
    try {
      await lobbyLogout();
    } catch (err) {
      console.error('[Blackjack] Logout error:', err);
    }
    setPlayer(null);
    setPage('login');
  }, [logout]);

  // 在房內就顯示牌桌，離開後回到原本的頁面
  const currentPage: AppPage = room ? 'game' : page;
  // 伺服器回報的最新餘額（結算、重領、離開房間）優先於登入時拿到的值
  const shownPlayer = player && balance !== null ? { ...player, balance } : player;

  return (
    <div className="min-h-screen bg-ink">
      {lastError && (
        <div
          role="alert"
          className="fixed top-4 inset-x-4 sm:inset-x-auto sm:right-4 z-50 px-4 py-3 bg-red-600 text-white rounded-xl shadow-lg"
        >
          {lastError}
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="fixed top-4 inset-x-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 z-40 px-4 py-3 bg-slate-800 text-white border border-orange-400/60 rounded-xl shadow-lg text-center"
        >
          {notice}
        </div>
      )}

      {currentPage === 'login' && (
        <LoginPage onLogin={handleLogin} />
      )}

      {currentPage === 'lobby' && shownPlayer && (
        <LobbyPage
          player={shownPlayer}
          connected={connected}
          loggedIn={loggedIn}
          rooms={rooms}
          onCreateRoom={createRoom}
          onJoinRoom={joinRoom}
          onRefreshRooms={getRooms}
          onRebuy={rebuy}
          onLogout={handleLogout}
        />
      )}

      {currentPage === 'game' && shownPlayer && room && (
        <GamePage
          player={shownPlayer}
          room={room}
          results={results}
          nextRoundAt={nextRoundAt}
          disconnectedUntil={disconnectedUntil}
          connected={connected && loggedIn}
          onStartBetting={startBetting}
          onPlaceBet={placeBet}
          onHit={hit}
          onStand={stand}
          onDouble={double}
          onSplit={split}
          onRebuy={rebuy}
          onLeaveRoom={leaveRoom}
        />
      )}

      <div className="py-1 text-center text-slate-600 text-[10px]" aria-hidden="true">
        v{VERSION}
      </div>
    </div>
  );
}

export default App;
