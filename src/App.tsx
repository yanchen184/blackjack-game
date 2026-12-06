/**
 * Blackjack 21 - Multiplayer Card Game
 * Version: 2.0.0 - Google Login + Balance Sync
 */

import { useState, useEffect, useCallback } from 'react';
import type { PlayerData, AppPage } from './types';
import { useWebSocket } from './hooks/useWebSocket';
import { AuthProvider } from './contexts/AuthContext';
import { useAuth } from './contexts/useAuth';
import LoginPage, { type LoginProvider } from './pages/LoginPage';
import { lobbyLogout, lobbyTicket } from './lobby';
import LobbyPage from './pages/LobbyPage';
import GamePage from './pages/GamePage';

const VERSION = '2.0.0';

function AppContent() {
  const { loading: authLoading, signOut } = useAuth();
  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [page, setPage] = useState<Exclude<AppPage, 'game'>>('login');
  const [provider, setProvider] = useState<LoginProvider>('google');

  const {
    connected,
    loggedIn,
    room,
    rooms,
    results,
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
    double
  } = useWebSocket();

  // Log version on mount
  useEffect(() => {
    console.log(`[Blackjack] Version ${VERSION}`);
  }, []);

  // Handle login
  const handleLogin = useCallback((playerData: PlayerData, loginProvider: LoginProvider) => {
    setPlayer(playerData);
    setProvider(loginProvider);
    login(playerData, loginProvider === 'lobby'
      ? async () => ({ lobbyTicket: await lobbyTicket() })
      : undefined);
    setPage('lobby');
  }, [login]);

  // Handle logout
  const handleLogout = useCallback(async () => {
    logout();
    try {
      if (provider === 'lobby') {
        await lobbyLogout();
      } else {
        await signOut();
      }
    } catch (err) {
      console.error('[Blackjack] Logout error:', err);
    }
    setPlayer(null);
    setPage('login');
  }, [logout, provider, signOut]);

  // Handle room creation
  const handleCreateRoom = useCallback(() => {
    createRoom();
  }, [createRoom]);

  // Handle room join
  const handleJoinRoom = useCallback((roomId: string) => {
    joinRoom(roomId);
  }, [joinRoom]);

  // Handle leave room
  const handleLeaveRoom = useCallback(() => {
    leaveRoom();
  }, [leaveRoom]);

  // 在房內就顯示牌桌，離開後回到原本的頁面
  const currentPage: AppPage = room ? 'game' : page;

  // 房間狀態更新時，帶入自己的最新餘額（離開房間後大廳仍顯示）
  const [prevRoom, setPrevRoom] = useState(room);
  if (room !== prevRoom) {
    setPrevRoom(room);
    const me = room?.players.find(p => p.id === player?.id);
    if (player && me && me.balance !== player.balance) {
      setPlayer({ ...player, balance: me.balance });
    }
  }

  // Show error toast
  useEffect(() => {
    if (lastError) {
      console.error('[Blackjack] Error:', lastError);
    }
  }, [lastError]);

  // Show loading while checking auth state
  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-4 border-amber-500 border-t-transparent mx-auto mb-4"></div>
          <p className="text-slate-400">載入中...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900">
      {/* Error toast */}
      {lastError && (
        <div className="fixed top-4 right-4 z-50 px-4 py-3 bg-red-500/90 text-white rounded-lg shadow-lg animate-pulse">
          {lastError}
        </div>
      )}

      {/* Pages */}
      {currentPage === 'login' && (
        <LoginPage onLogin={handleLogin} />
      )}

      {currentPage === 'lobby' && player && (
        <LobbyPage
          player={player}
          connected={connected}
          loggedIn={loggedIn}
          rooms={rooms}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onRefreshRooms={getRooms}
          onLogout={handleLogout}
        />
      )}

      {currentPage === 'game' && player && room && (
        <GamePage
          player={player}
          room={room}
          results={results}
          onStartBetting={startBetting}
          onPlaceBet={placeBet}
          onHit={hit}
          onStand={stand}
          onDouble={double}
          onLeaveRoom={handleLeaveRoom}
        />
      )}

      {/* Version badge */}
      <div className="fixed bottom-2 left-2 text-slate-600 text-xs">
        v{VERSION}
      </div>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;
