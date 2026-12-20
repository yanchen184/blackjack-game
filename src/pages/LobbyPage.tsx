/**
 * 大廳：房間列表、建立房間、個人戰績、規則。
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

const PHASE_LABEL: Record<string, { text: string; tone: string }> = {
  waiting: { text: '等待中', tone: 'bg-green-600/40 text-green-100 ring-green-400/60' },
  betting: { text: '下注中', tone: 'bg-amber-600/40 text-amber-100 ring-amber-400/60' },
  dealing: { text: '發牌中', tone: 'bg-blue-600/40 text-blue-100 ring-blue-400/60' },
  playing: { text: '遊戲中', tone: 'bg-blue-600/40 text-blue-100 ring-blue-400/60' },
  dealer: { text: '莊家回合', tone: 'bg-purple-600/40 text-purple-100 ring-purple-400/60' },
  result: { text: '結算中', tone: 'bg-slate-600/40 text-slate-100 ring-slate-400/60' },
};

const RULES = [
  'Blackjack 賠 3:2',
  '莊家 17 點停牌',
  '可加倍、分牌一次，不提供保險／投降',
];

const PRESS = 'active:scale-[0.98] transition-[transform,background-color,opacity] duration-100 disabled:active:scale-100';
const PANEL = 'bg-[#0e231c] rounded-2xl border border-[#3f6b55]';
const OUTLINE = 'border border-[#4f7f66] hover:bg-emerald-900/40 text-slate-100';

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
    { label: '總場次', value: player.stats.totalGames },
    { label: '勝場', value: player.stats.wins },
    { label: '敗場', value: player.stats.losses },
    { label: '21點', value: player.stats.blackjacks },
  ];

  const statsPanel = (
    <section aria-labelledby="stats-title" className={`${PANEL} px-3 py-2.5 sm:p-5 lg:px-6 max-lg:order-2 lg:col-start-2 lg:row-start-1`}>
      <h2 id="stats-title" className="text-white text-[1.375rem] lg:text-[2rem] font-bold mb-1 sm:mb-3 lg:mb-4">我的戰績</h2>
      <dl className="grid grid-cols-2 border-t border-[#3f6b55]">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`py-1 sm:py-2 lg:py-2.5 px-2.5 lg:px-3 border-[#3f6b55] ${i < 2 ? 'border-b' : ''} ${i % 2 === 1 ? 'border-l' : ''}`}
          >
            <dt className="text-slate-300 text-base lg:text-lg">{s.label}</dt>
            <dd className="text-white text-[2rem] leading-none sm:leading-tight lg:text-[2.5rem] font-bold tabular-nums mt-0.5">{s.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );

  return (
    <div className="min-h-screen">
      <header className="border-b border-[#3f6b55] px-4 lg:px-[1.875rem] py-2.5 sm:py-3 lg:py-4">
        <div className="max-w-[90rem] mx-auto flex flex-wrap justify-between items-center gap-x-3 gap-y-2 sm:gap-3">
          <div className="flex items-center justify-between gap-3 sm:gap-4 max-sm:w-full">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-amber-400 whitespace-nowrap">
              <span aria-hidden="true" className="mr-1.5 lg:mr-4 lg:text-[3.25rem] lg:leading-none align-[-0.1em]">♠</span>21點 Blackjack
            </h1>
            <p className="flex items-center gap-1.5 lg:gap-2.5 text-slate-200 text-base sm:text-sm lg:text-lg whitespace-nowrap lg:ml-4" aria-live="polite">
              <span className={`w-2 h-2 rounded-full ${online ? 'bg-green-500' : 'bg-red-500 animate-pulse motion-reduce:animate-none'}`} aria-hidden="true" />
              {online ? '已連線' : '連線中...'}
            </p>
          </div>

          <div className="flex items-center gap-3 max-sm:w-full">
            <div className="flex items-center gap-4 sm:gap-3 max-sm:flex-1 min-w-0 min-h-11 lg:min-h-12 px-3 sm:px-4 lg:px-7 lg:gap-6 rounded-xl border border-[#4f7f66] bg-black/20">
              <span className="text-white font-semibold text-base lg:text-xl max-w-[10rem] sm:max-w-[12rem] truncate">{player.name}</span>
              <span className="text-amber-400 text-lg sm:text-base lg:text-xl font-bold tabular-nums">${player.balance.toLocaleString()}</span>
            </div>
            <button
              onClick={onLogout}
              className={`min-h-11 lg:min-h-12 max-sm:w-[5.125rem] px-4 lg:px-5 text-lg sm:text-base lg:text-xl font-semibold sm:font-normal ${OUTLINE} rounded-xl ${PRESS}`}
            >
              登出
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[90rem] mx-auto px-4 lg:px-11 py-4 sm:py-8 lg:py-12">
        {player.balance < DEFAULT_MIN_BET && (
          <div role="status" className="mb-4 sm:mb-6 flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl bg-amber-500/10 border border-amber-500/40">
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

        <div className="grid lg:grid-cols-[minmax(0,1fr)_27rem] gap-4 sm:gap-6 lg:gap-10 items-start">
          {statsPanel}

          <section aria-labelledby="rooms-title" className="max-lg:order-1 lg:col-start-1 lg:row-start-1 lg:row-span-2">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3 sm:mb-4 lg:mb-6">
              <h2 id="rooms-title" className="text-white text-[1.625rem] lg:text-[2.5rem] font-bold">
                房間列表 <span className="text-slate-400 font-normal text-sm tabular-nums">({rooms.length})</span>
              </h2>
              <div className="flex gap-2">
                <button
                  onClick={() => onCreateRoom()}
                  disabled={!loggedIn}
                  className={`min-h-11 lg:min-h-[3.125rem] px-4 sm:px-6 lg:px-9 bg-amber-500 hover:bg-amber-400 text-slate-900 font-bold lg:text-xl rounded-lg lg:rounded-xl disabled:opacity-50 shadow-lg shadow-amber-500/20 ${PRESS}`}
                >
                  + 建立房間
                </button>
                <button
                  onClick={handleRefresh}
                  disabled={!loggedIn || refreshing}
                  aria-busy={refreshing}
                  className={`min-h-11 lg:min-h-[3.125rem] min-w-[6.5rem] px-4 lg:px-6 lg:text-xl font-semibold ${OUTLINE} rounded-lg lg:rounded-xl disabled:opacity-50 inline-flex items-center justify-center ${PRESS}`}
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
            </div>

            {rooms.length === 0 ? (
              <div className="py-12 text-center rounded-xl border border-dashed border-emerald-900">
                <p className="text-slate-300 mb-1">目前沒有房間</p>
                <p className="text-slate-500 text-sm">建立一個房間開始遊戲吧！</p>
              </div>
            ) : (
              <ul className="flex flex-col gap-3 lg:gap-[1.125rem]">
                {rooms.map(room => {
                  const phase = PHASE_LABEL[room.phase] ?? { text: room.phase, tone: PHASE_LABEL.result.tone };
                  const full = room.playerCount >= room.maxPlayers;
                  const busy = room.phase !== 'waiting' && room.phase !== 'result';
                  return (
                    <li key={room.id} className="px-3 py-2 sm:px-5 sm:py-5 lg:px-6 flex items-center justify-between gap-3 rounded-xl bg-[#091c15] border border-[#3f6b55]">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 lg:gap-7 sm:mb-1">
                          <span className="text-white font-mono font-bold text-[1.375rem] leading-tight sm:text-3xl lg:text-[2.25rem] lg:tracking-wider">{room.id}</span>
                          <span className={`text-xs sm:text-sm lg:text-lg font-semibold px-2 lg:px-4 py-0.5 rounded-md lg:rounded-lg ring-1 ${phase.tone}`}>{phase.text}</span>
                        </div>
                        <div className="text-slate-300 lg:text-slate-200 text-sm sm:text-lg lg:text-[1.375rem] truncate">
                          房主 {room.hostName}<span aria-hidden="true" className="mx-1 lg:mx-8 text-slate-500">｜</span>下注 ${room.minBet} – ${room.maxBet}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 lg:gap-11 shrink-0">
                        <p className="text-white text-base font-bold sm:font-normal sm:text-slate-200 sm:text-xl lg:text-white lg:text-2xl lg:font-bold tabular-nums" aria-label={`${room.playerCount} / ${room.maxPlayers} 位玩家`}>
                          {room.playerCount}/{room.maxPlayers}
                        </p>
                        <button
                          onClick={() => onJoinRoom(room.id)}
                          disabled={!loggedIn || full || busy}
                          title={full ? '房間已滿' : busy ? '牌局進行中，等這局結束再加入' : undefined}
                          className={`min-h-11 sm:min-h-[3.125rem] min-w-[4.5rem] sm:min-w-[7rem] px-4 sm:text-lg lg:text-[1.375rem] bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed ${PRESS}`}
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

          <section aria-labelledby="rules-title" className={`${PANEL} px-3 py-2.5 sm:p-5 lg:px-6 max-lg:order-3 lg:col-start-2 lg:row-start-2`}>
            <h2 id="rules-title" className="text-white text-[1.375rem] lg:text-[2rem] font-bold mb-1 sm:mb-2 lg:mb-3">規則</h2>
            <ul className="flex flex-col gap-0.5 sm:gap-1 lg:gap-1.5 text-slate-100 text-base lg:text-xl">
              {RULES.map(rule => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
