/**
 * 牌桌：莊家、座位、下注與行動、結算。
 */

import type { ReactNode } from 'react';
import type { PlayerData, RoomState, GameResult } from '../types';
import Hand from '../components/Hand';
import PlayerSlot from '../components/PlayerSlot';
import BetSelector from '../components/BetSelector';

interface GamePageProps {
  player: PlayerData;
  room: RoomState;
  results: GameResult[] | null;
  connected: boolean;
  onStartBetting: () => void;
  onPlaceBet: (amount: number) => void;
  onHit: () => void;
  onStand: () => void;
  onDouble: () => void;
  onRebuy: () => void;
  onLeaveRoom: () => void;
}

const PRESS = 'active:scale-[0.98] transition-[transform,background-color,opacity] duration-100 disabled:active:scale-100 motion-reduce:transition-none';
const BIG_BUTTON = `min-h-12 px-8 font-bold text-lg sm:text-xl rounded-xl shadow-lg disabled:opacity-50 ${PRESS}`;

const OUTCOME_TEXT: Record<string, string> = {
  win: '贏了',
  lose: '輸了',
  push: '平手',
  blackjack: '21點！',
  bust: '爆牌'
};

function outcomeTone(outcome: string): string {
  if (outcome === 'win' || outcome === 'blackjack') return 'bg-green-500/20 text-green-300';
  if (outcome === 'lose' || outcome === 'bust') return 'bg-red-500/20 text-red-300';
  return 'bg-slate-500/20 text-slate-300';
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="text-center text-slate-400">{children}</p>;
}

export default function GamePage({
  player,
  room,
  results,
  connected,
  onStartBetting,
  onPlaceBet,
  onHit,
  onStand,
  onDouble,
  onRebuy,
  onLeaveRoom
}: GamePageProps) {
  const isHost = room.hostId === player.id;
  const me = room.players.find(p => p.id === player.id);
  const balance = me?.balance ?? player.balance;
  const isMyTurn = room.currentPlayerId === player.id;
  const canDouble = !!me && me.hand.length === 2 && me.bet * 2 <= me.balance;
  const broke = balance < room.settings.minBet;
  const currentName = room.players[room.currentPlayerIndex]?.name;

  const phaseText = (() => {
    switch (room.phase) {
      case 'waiting': return '等待開局';
      case 'betting': return broke ? '本局觀戰' : '請下注';
      case 'dealing': return '發牌中…';
      case 'playing': return isMyTurn ? '輪到你了！' : `${currentName ?? ''} 的回合`;
      case 'dealer': return '莊家回合…';
      case 'result': return '本局結束';
      default: return '';
    }
  })();

  const rebuyPanel = (
    <div role="status" className="flex flex-col sm:flex-row items-center justify-center gap-3 text-center">
      <p className="text-amber-200">餘額不足最低注 ${room.settings.minBet}，本局觀戰。</p>
      <button
        onClick={onRebuy}
        disabled={!connected}
        className={`min-h-11 px-4 bg-amber-500 hover:bg-amber-400 text-slate-900 font-semibold rounded-lg disabled:opacity-50 ${PRESS}`}
      >
        重領 $1,000 籌碼
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <header className="sticky top-0 z-10 bg-slate-900/80 backdrop-blur-md border-b border-slate-700/70 px-4 py-2">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 sm:gap-3 min-w-0">
            <button
              onClick={onLeaveRoom}
              className={`min-h-11 px-2 -ml-2 text-slate-300 hover:text-white hover:bg-slate-700/60 rounded-lg shrink-0 ${PRESS}`}
            >
              &larr; 離開
            </button>
            <div className="min-w-0">
              <h1 className="text-white font-bold leading-tight whitespace-nowrap">房間 <span className="font-mono">{room.id}</span></h1>
              <p className="text-slate-400 text-xs sm:text-sm truncate">
                第 {room.roundNumber} 局
                <span className="sm:hidden text-amber-400 font-bold" aria-live="polite"> · {phaseText}</span>
              </p>
            </div>
          </div>

          <p className="hidden sm:block text-amber-400 font-bold text-lg text-center truncate" aria-live="polite">
            {phaseText}
          </p>

          <div className="bg-slate-800/80 px-3 py-1.5 rounded-lg text-right shrink-0">
            <p className="text-white text-sm font-medium max-w-[7rem] sm:max-w-[10rem] truncate">{player.name}</p>
            <p className="text-amber-400 text-sm font-bold tabular-nums">${balance.toLocaleString()}</p>
          </div>
        </div>
      </header>

      {!connected && (
        <div role="status" className="bg-red-600/90 text-white text-sm text-center py-2 px-4">
          連線中斷，正在重新連線…
        </div>
      )}

      <main className="flex-1 p-3 sm:p-4 max-w-6xl mx-auto w-full">
        <section aria-label="莊家" className="bg-gradient-to-b from-green-900/40 to-green-800/30 rounded-xl p-4 sm:p-6 mb-4 sm:mb-6 border border-green-700/30">
          <p className="text-slate-300 text-sm mb-2 text-center">莊家</p>
          {room.dealer?.hand?.length > 0 ? (
            <Hand
              cards={room.dealer.hand}
              value={room.dealer.hidden ? undefined : room.dealer.handValue}
              isDealer
              size="lg"
            />
          ) : (
            <div className="h-28 flex items-center justify-center text-slate-500">等待發牌…</div>
          )}
        </section>

        <section aria-label="行動" className="bg-slate-800/50 rounded-xl p-4 sm:p-6 mb-4 sm:mb-6 border border-slate-700">
          {room.phase === 'waiting' && isHost && (
            <div className="flex flex-col items-center gap-4">
              {broke && rebuyPanel}
              <button
                onClick={onStartBetting}
                disabled={!connected}
                className={`${BIG_BUTTON} bg-green-600 hover:bg-green-500 text-white shadow-green-500/25`}
              >
                開始遊戲
              </button>
            </div>
          )}

          {room.phase === 'waiting' && !isHost && (
            <div className="flex flex-col items-center gap-4">
              {broke && rebuyPanel}
              <Notice>等待房主開始遊戲…</Notice>
            </div>
          )}

          {room.phase === 'betting' && me && broke && rebuyPanel}

          {room.phase === 'betting' && me && !broke && !me.isReady && (
            <BetSelector
              minBet={room.settings.minBet}
              maxBet={room.settings.maxBet}
              balance={me.balance}
              onPlaceBet={onPlaceBet}
              disabled={!connected}
            />
          )}

          {room.phase === 'betting' && me?.isReady && (
            <div className="text-center">
              <p className="text-green-400 font-bold text-xl mb-2 tabular-nums">已下注: ${me.bet}</p>
              <p className="text-slate-400">等待其他玩家…</p>
            </div>
          )}

          {room.phase === 'dealing' && <Notice>發牌中…</Notice>}

          {room.phase === 'playing' && isMyTurn && me?.status === 'playing' && (
            <div className="grid grid-cols-2 sm:flex sm:justify-center gap-3">
              <button
                onClick={onHit}
                disabled={!connected}
                className={`${BIG_BUTTON} bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/25`}
              >
                要牌
              </button>
              <button
                onClick={onStand}
                disabled={!connected}
                className={`${BIG_BUTTON} bg-amber-500 hover:bg-amber-400 text-slate-900 shadow-amber-500/25`}
              >
                停牌
              </button>
              {canDouble && (
                <button
                  onClick={onDouble}
                  disabled={!connected}
                  className={`${BIG_BUTTON} col-span-2 bg-purple-600 hover:bg-purple-500 text-white shadow-purple-500/25`}
                >
                  加倍
                </button>
              )}
            </div>
          )}

          {room.phase === 'playing' && !isMyTurn && (
            <Notice>{me?.status === 'waiting' ? '本局觀戰中，' : ''}等待 {currentName} 行動中…</Notice>
          )}

          {room.phase === 'dealer' && <Notice>莊家翻牌中…</Notice>}

          {room.phase === 'result' && (
            <div className="flex flex-col items-center gap-4 text-center">
              <h2 className="text-2xl font-bold text-white">本局結束！</h2>

              {results && results.length > 0 && (
                <ul className="flex flex-wrap justify-center gap-2">
                  {results.map(result => (
                    <li key={result.playerId} className={`px-4 py-2 rounded-lg tabular-nums ${outcomeTone(result.outcome)}`}>
                      {result.playerName}: {OUTCOME_TEXT[result.outcome] ?? result.outcome}
                      {result.payout !== 0 && ` (${result.payout > 0 ? '+' : '-'}$${Math.abs(result.payout)})`}
                    </li>
                  ))}
                </ul>
              )}

              {broke && rebuyPanel}

              {isHost && results && (
                <button
                  onClick={onStartBetting}
                  disabled={!connected}
                  className={`${BIG_BUTTON} bg-green-600 hover:bg-green-500 text-white shadow-green-500/25`}
                >
                  下一局
                </button>
              )}

              {!isHost && <p className="text-slate-400">等待房主開始下一局…</p>}
            </div>
          )}
        </section>

        <section aria-label="座位" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4">
          {room.players.map(p => (
            <PlayerSlot
              key={p.id}
              player={{ ...p, isMe: p.id === player.id }}
              isCurrentPlayer={room.currentPlayerId === p.id}
              result={results?.find(r => r.playerId === p.id)}
            />
          ))}

          {Array.from({ length: Math.max(0, room.settings.maxPlayers - room.players.length) }).map((_, i) => (
            <div
              key={`empty-${i}`}
              className="hidden sm:flex bg-slate-800/30 rounded-xl p-4 border border-dashed border-slate-700 items-center justify-center min-h-[160px]"
            >
              <span className="text-slate-600">空位</span>
            </div>
          ))}
        </section>
      </main>

      <footer className="bg-slate-900/80 border-t border-slate-700 px-4 py-2">
        <div className="max-w-6xl mx-auto flex flex-wrap justify-center gap-x-6 gap-y-1 text-xs text-slate-500">
          <span>下注: ${room.settings.minBet} - ${room.settings.maxBet}</span>
          <span>玩家: {room.players.length}/{room.settings.maxPlayers}</span>
          <span>牌組: {room.settings.numDecks}</span>
        </div>
      </footer>
    </div>
  );
}
