/**
 * Blackjack 21 - Multiplayer Card Game
 * Version: 2.0.0 - Google Login + Balance Sync
 */

import { useState, useEffect, useCallback } from 'react';
import type { PlayerData, AppPage } from './types';
import { useWebSocket } from './hooks/useWebSocket';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import LoginPage from './pages/LoginPage';
import LobbyPage from './pages/LobbyPage';
import GamePage from './pages/GamePage';

const VERSION = '2.0.0';

function AppContent() {
  const { loading: authLoading, signOut } = useAuth();
  const [player, setPlayer] = useState<PlayerData | null>(null);
  const [page, setPage] = useState<AppPage>('login');

  const {
    connected,
    loggedIn,
    room,
    rooms,
    results,
    lastError,
    login,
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
  const handleLogin = useCallback((playerData: PlayerData) => {
    setPlayer(playerData);
    login(playerData);
    setPage('lobby');
  }, [login]);

  // Handle logout
  const handleLogout = useCallback(async () => {
    // 同時登出 Firebase
    await signOut();
    setPlayer(null);
    setPage('login');
  }, [signOut]);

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

  // Navigate to game when room is joined
  useEffect(() => {
    if (room) {
      console.log('[App] Room updated:', { phase: room.phase, roundNumber: room.roundNumber, players: room.players.map(p => ({ id: p.id, isReady: p.isReady })) });
      setPage('game');
    } else if (page === 'game') {
      setPage('lobby');
    }
  }, [room, page]);

  // Update player balance from room
  useEffect(() => {
    if (room && player) {
      const me = room.players.find(p => p.id === player.id);
      if (me && me.balance !== player.balance) {
        setPlayer(prev => prev ? { ...prev, balance: me.balance } : null);
      }
    }
  }, [room, player]);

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
      {page === 'login' && (
        <LoginPage onLogin={handleLogin} />
      )}

      {page === 'lobby' && player && (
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

      {page === 'game' && player && room && (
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
