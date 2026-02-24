/**
 * Lobby Page - Room list and creation
 * Version: 1.0.0
 */

import { useEffect, useState } from 'react';
import type { PlayerData, RoomListItem } from '../types';

interface LobbyPageProps {
  player: PlayerData;
  connected: boolean;
  loggedIn: boolean;
  rooms: RoomListItem[];
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onRefreshRooms: () => void;
  onLogout: () => void;
}

export default function LobbyPage({
  player,
  connected,
  loggedIn,
  rooms,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onLogout
}: LobbyPageProps) {
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (connected && loggedIn) {
      // Small delay to ensure connection is stable
      const timer = setTimeout(() => {
        onRefreshRooms();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [connected, loggedIn, onRefreshRooms]);

  const handleRefresh = () => {
    setRefreshing(true);
    onRefreshRooms();
    setTimeout(() => setRefreshing(false), 500);
  };

  const getPhaseText = (phase: string) => {
    switch (phase) {
      case 'waiting': return 'Waiting';
      case 'betting': return 'Betting';
      case 'playing': return 'Playing';
      case 'dealer': return 'Dealer Turn';
      case 'result': return 'Results';
      default: return phase;
    }
  };

  const getPhaseColor = (phase: string) => {
    switch (phase) {
      case 'waiting': return 'text-green-400';
      case 'betting': return 'text-amber-400';
      case 'playing': return 'text-blue-400';
      case 'dealer': return 'text-purple-400';
      case 'result': return 'text-slate-400';
      default: return 'text-slate-400';
    }
  };

  return (
    <div className="min-h-screen p-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <div className="flex justify-between items-center mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white">
              <span className="text-red-500">Black</span>jack
              <span className="text-amber-400 ml-2">21</span>
            </h1>
            <p className="text-slate-400 text-sm">Lobby</p>
          </div>

          <div className="flex items-center gap-4">
            {/* Connection status */}
            <div className="flex items-center gap-2">
              <div className={`w-2 h-2 rounded-full ${connected && loggedIn ? 'bg-green-500' : 'bg-red-500'}`} />
              <span className="text-slate-400 text-sm">
                {connected && loggedIn ? 'Connected' : 'Connecting...'}
              </span>
            </div>

            {/* Player info */}
            <div className="bg-slate-800/50 px-4 py-2 rounded-lg">
              <p className="text-white font-medium">{player.name}</p>
              <p className="text-amber-400 text-sm font-bold">${player.balance.toLocaleString()}</p>
            </div>

            <button
              onClick={onLogout}
              className="px-3 py-2 text-slate-400 hover:text-white transition-colors"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-4 mb-6">
          <button
            onClick={onCreateRoom}
            disabled={!loggedIn}
            className="px-6 py-3 bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white font-bold rounded-lg transition-all disabled:opacity-50 shadow-lg shadow-green-500/25"
          >
            + Create Room
          </button>

          <button
            onClick={handleRefresh}
            disabled={!loggedIn || refreshing}
            className="px-6 py-3 bg-slate-700 hover:bg-slate-600 text-white rounded-lg transition-all disabled:opacity-50"
          >
            {refreshing ? (
              <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              'Refresh'
            )}
          </button>
        </div>

        {/* Room List */}
        <div className="bg-slate-800/50 backdrop-blur-sm rounded-2xl border border-slate-700 overflow-hidden">
          <div className="p-4 border-b border-slate-700">
            <h2 className="text-white font-bold">Available Rooms ({rooms.length})</h2>
          </div>

          {rooms.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-slate-400 mb-2">No rooms available</p>
              <p className="text-slate-500 text-sm">Create a room to start playing!</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-700">
              {rooms.map(room => (
                <div
                  key={room.id}
                  className="p-4 flex items-center justify-between hover:bg-slate-700/30 transition-colors"
                >
                  <div className="flex-1">
                    <div className="flex items-center gap-3 mb-1">
                      <span className="text-white font-mono font-bold">{room.id}</span>
                      <span className={`text-xs px-2 py-0.5 rounded ${getPhaseColor(room.phase)} bg-slate-900/50`}>
                        {getPhaseText(room.phase)}
                      </span>
                    </div>
                    <div className="text-slate-400 text-sm">
                      Host: {room.hostName} • Bet: ${room.minBet} - ${room.maxBet}
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <p className="text-white">{room.playerCount} / {room.maxPlayers}</p>
                      <p className="text-slate-500 text-xs">players</p>
                    </div>

                    <button
                      onClick={() => onJoinRoom(room.id)}
                      disabled={!loggedIn || room.playerCount >= room.maxPlayers || (room.phase !== 'waiting' && room.phase !== 'result')}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-900 font-bold rounded-lg transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      Join
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Player Stats */}
        <div className="mt-6 grid grid-cols-4 gap-4">
          <div className="bg-slate-800/50 rounded-lg p-4 text-center">
            <p className="text-2xl font-bold text-white">{player.stats.totalGames}</p>
            <p className="text-slate-400 text-sm">Games</p>
          </div>
          <div className="bg-slate-800/50 rounded-lg p-4 text-center">
            <p className="text-2xl font-bold text-green-400">{player.stats.wins}</p>
            <p className="text-slate-400 text-sm">Wins</p>
          </div>
          <div className="bg-slate-800/50 rounded-lg p-4 text-center">
            <p className="text-2xl font-bold text-red-400">{player.stats.losses}</p>
            <p className="text-slate-400 text-sm">Losses</p>
          </div>
          <div className="bg-slate-800/50 rounded-lg p-4 text-center">
            <p className="text-2xl font-bold text-amber-400">{player.stats.blackjacks}</p>
            <p className="text-slate-400 text-sm">Blackjacks</p>
          </div>
        </div>
      </div>
    </div>
  );
}
