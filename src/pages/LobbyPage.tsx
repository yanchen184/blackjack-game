/**
 * 大廳：房間列表、建立房間、個人戰績。
 */

import { useEffect, useState } from 'react';
import type { PlayerData, RoomListItem } from '../types';
import { DEFAULT_MIN_BET } from '../constants';

interface LobbyPageProps {
  player: PlayerData;
  connected: boolean;
  loggedIn: boolean;
  rooms: RoomListItem[];
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onRefreshRooms: () => void;
  onRebuy: () => void;
  onLogout: () => void;
}

const PHASE_LABEL: Record<string, { text: string; color: string }> = {
  waiting: { text: '等待中', color: 'text-green-400' },
  betting: { text: '下注中', color: 'text-amber-400' },
  dealing: { text: '發牌中', color: 'text-blue-400' },
  playing: { text: '遊戲中', color: 'text-blue-400' },
  dealer: { text: '莊家回合', color: 'text-purple-400' },
  result: { text: '結算中', color: 'text-slate-400' },
};

const PRESS = 'active:scale-[0.98] transition-[transform,background-color,opacity] duration-100 disabled:active:scale-100';

export default function LobbyPage({
  player,
  connected,
  loggedIn,
  rooms,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onRebuy,
  onLogout
}: LobbyPageProps) {
  const [refreshing, setRefreshing] = useState(false);
  const online = connected && loggedIn;

  useEffect(() => {
    if (!online) return;
    const timer = setTimeout(onRefreshRooms, 100);
    return () => clearTimeout(timer);
  }, [online, onRefreshRooms]);

  const handleRefresh = () => {
    setRefreshing(true);
    onRefreshRooms();
    setTimeout(() => setRefreshing(false), 500);
  };

  const stats = [
    { label: '總場次', value: player.stats.totalGames, color: 'text-white' },
    { label: '勝場', value: player.stats.wins, color: 'text-green-400' },
    { label: '敗場', value: player.stats.losses, color: 'text-red-400' },
    { label: '21點', value: player.stats.blackjacks, color: 'text-amber-400' },
  ];

  return (
    <div className="min-h-screen px-4 py-4 sm:py-6">
      <div className="max-w-4xl mx-auto">
        <header className="flex flex-wrap justify-between items-center gap-3 mb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              <span className="text-red-500">21點</span>
              <span className="text-amber-400 ml-2">Blackjack</span>
            </h1>
            <p className="flex items-center gap-2 text-slate-400 text-sm" aria-live="polite">
              <span className={`w-2 h-2 rounded-full ${online ? 'bg-green-500' : 'bg-red-500 animate-pulse motion-reduce:animate-none'}`} aria-hidden="true" />
              {online ? '已連線' : '連線中...'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="bg-slate-800/60 px-3 py-1.5 rounded-lg text-right">
              <p className="text-white font-medium text-sm max-w-[10rem] truncate">{player.name}</p>
              <p className="text-amber-400 text-sm font-bold tabular-nums">${player.balance.toLocaleString()}</p>
            </div>
            <button
              onClick={onLogout}
              className={`min-h-11 px-3 text-slate-300 hover:text-white hover:bg-slate-700/60 rounded-lg ${PRESS}`}
            >
              登出
            </button>
          </div>
        </header>

        {player.balance < DEFAULT_MIN_BET && (
          <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/40">
            <p className="text-amber-200 text-sm">籌碼不足最低注 ${DEFAULT_MIN_BET}，可免費補回 $1,000 繼續玩。</p>
            <button
              onClick={onRebuy}
              disabled={!online}
              className={`min-h-11 px-4 bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold rounded-lg disabled:opacity-50 ${PRESS}`}
            >
              重領 $1,000 籌碼
            </button>
          </div>
        )}

        <div className="flex gap-3 mb-6">
          <button
            onClick={() => onCreateRoom()}
            disabled={!loggedIn}
            className={`flex-1 sm:flex-none min-h-12 px-6 bg-green-600 hover:bg-green-500 text-white font-bold rounded-xl disabled:opacity-50 shadow-lg shadow-green-500/20 ${PRESS}`}
          >
            + 建立房間
          </button>

          <button
            onClick={handleRefresh}
            disabled={!loggedIn || refreshing}
            aria-busy={refreshing}
            className={`min-h-12 min-w-[7rem] px-5 bg-slate-700 hover:bg-slate-600 text-white rounded-xl disabled:opacity-50 inline-flex items-center justify-center ${PRESS}`}
          >
            {refreshing ? (
              <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" aria-label="重新整理中">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              '重新整理'
            )}
          </button>
        </div>

        <section className="bg-slate-800/50 backdrop-blur-sm rounded-2xl border border-slate-700 overflow-hidden">
          <h2 className="p-4 border-b border-slate-700 text-white font-bold">可加入房間 ({rooms.length})</h2>

          {rooms.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-slate-300 mb-1">目前沒有房間</p>
              <p className="text-slate-500 text-sm">建立一個房間開始遊戲吧！</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-700">
              {rooms.map(room => {
                const phase = PHASE_LABEL[room.phase] ?? { text: room.phase, color: 'text-slate-400' };
                const full = room.playerCount >= room.maxPlayers;
                const busy = room.phase !== 'waiting' && room.phase !== 'result';
                return (
                  <li key={room.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-white font-mono font-bold">{room.id}</span>
                        <span className={`text-xs px-2 py-0.5 rounded ${phase.color} bg-slate-900/50`}>{phase.text}</span>
                      </div>
                      <div className="text-slate-400 text-sm truncate">
                        房主: {room.hostName} • 下注: ${room.minBet} - ${room.maxBet}
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <p className="text-white text-sm tabular-nums" aria-label={`${room.playerCount} / ${room.maxPlayers} 位玩家`}>
                        {room.playerCount}/{room.maxPlayers}
                      </p>
                      <button
                        onClick={() => onJoinRoom(room.id)}
                        disabled={!loggedIn || full || busy}
                        title={full ? '房間已滿' : busy ? '牌局進行中，等這局結束再加入' : undefined}
                        className={`min-h-11 min-w-[4.5rem] px-4 bg-amber-500 hover:bg-amber-400 text-slate-900 font-bold rounded-lg disabled:opacity-50 disabled:cursor-not-allowed ${PRESS}`}
                      >
                        加入
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <dl className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3">
          {stats.map(s => (
            <div key={s.label} className="bg-slate-800/50 rounded-xl p-4 text-center flex flex-col-reverse">
              <dt className="text-slate-400 text-sm">{s.label}</dt>
              <dd className={`text-2xl font-bold tabular-nums ${s.color}`}>{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
