/**
 * 牌桌：莊家、座位、下注與行動、結算。
 */

import { useCallback, useId, useState, type ReactNode } from 'react';
import type { PlayerData, RoomState, GameResult } from '../types';
import Hand from '../components/Hand';
import PlayerSlot from '../components/PlayerSlot';
import BetSelector from '../components/BetSelector';
import LeaveConfirmDialog from '../components/LeaveConfirmDialog';
import { secondsUntil, useNow } from '../hooks/useNow';

interface GamePageProps {
  player: PlayerData;
  room: RoomState;
  results: GameResult[] | null;
  /** 結算畫面自動回到等待的時間點（本機時間）。 */
  nextRoundAt: number | null;
  /** 斷線中玩家的保留期限（本機時間），以 playerId 為鍵。 */
  disconnectedUntil: Record<string, number>;
  connected: boolean;
  onStartBetting: () => void;
  onPlaceBet: (amount: number) => void;
  onHit: () => void;
  onStand: () => void;
  onDouble: () => void;
  onSplit: () => void;
  onRebuy: () => void;
  onLeaveRoom: () => void;
}

const PRESS = 'active:scale-[0.98] transition-[transform,background-color,opacity] duration-100 disabled:active:scale-100 motion-reduce:transition-none';
const BIG_BUTTON = `min-h-12 px-8 font-bold text-lg sm:text-2xl rounded-xl shadow-lg disabled:opacity-50 ${PRESS}`;
const ACTION_BUTTON = `h-12 sm:h-[4.875rem] sm:w-[13.75rem] font-bold text-[1.375rem] sm:text-3xl rounded-xl shadow-lg disabled:opacity-50 ${PRESS}`;
const GOLD = 'bg-amber-500 hover:bg-amber-400 text-slate-900 shadow-amber-500/25';

const OUTCOME_TEXT: Record<string, string> = {
  win: '贏了',
  lose: '輸了',
  push: '平手',
  blackjack: '21點！',
  bust: '爆牌'
};

function outcomeTone(outcome: string): string {
  if (outcome === 'win' || outcome === 'blackjack') return 'text-green-300';
  if (outcome === 'lose' || outcome === 'bust') return 'text-red-300';
  return 'text-slate-200';
}

function Notice({ children }: { children: ReactNode }) {
  return <p className="text-center text-slate-300 sm:text-lg">{children}</p>;
}

/** 桌面上方的弧形規則字。 */
function TableArc({ tight = false }: { tight?: boolean }) {
  const id = useId();
  return (
    <svg viewBox="0 0 760 80" aria-hidden="true" className={`block w-full max-w-[20rem] sm:max-w-none sm:w-[44rem] h-auto mx-auto -mt-2 ${tight ? '-mb-4' : '-mb-1'} sm:mt-0 sm:-mb-6`}>
      <path id={id} d="M 20 74 Q 380 -6 740 74" fill="none" />
      <text className="fill-amber-300/80 font-serif text-[28px] font-bold tracking-[0.06em]">
        <textPath href={`#${id}`} startOffset="50%" textAnchor="middle">BLACKJACK PAYS 3 TO 2 · 莊家 17 點停牌</textPath>
      </text>
    </svg>
  );
}

export default function GamePage({
  player,
  room,
  results,
  nextRoundAt,
  disconnectedUntil,
  connected,
  onStartBetting,
  onPlaceBet,
  onHit,
  onStand,
  onDouble,
  onSplit,
  onRebuy,
  onLeaveRoom
}: GamePageProps) {
  const isHost = room.hostId === player.id;
  const me = room.players.find(p => p.id === player.id);
  const balance = me?.balance ?? player.balance;
  const isMyTurn = room.currentPlayerId === player.id;
  const split = me?.splitHand ?? null;
  const hand = me && split && me.activeHand === 1 ? split : me;
  const totalBet = (me?.bet ?? 0) + (split?.bet ?? 0);
  const canDouble = !!me && !!hand && hand.hand.length === 2 && totalBet + hand.bet <= me.balance;
  const canSplit = !!me && !split && me.hand.length === 2 && me.hand[0].value === me.hand[1].value && me.bet * 2 <= me.balance;
  const broke = balance < room.settings.minBet;
  const currentName = room.players[room.currentPlayerIndex]?.name;
  const isResult = room.phase === 'result';
  const myActions = room.phase === 'playing' && isMyTurn && hand?.status === 'playing';
  const actionCount = 2 + (canDouble ? 1 : 0) + (canSplit ? 1 : 0);
  const emptySeats = Math.max(0, room.settings.maxPlayers - room.players.length);
  const [confirmingLeave, setConfirmingLeave] = useState(false);
  const ticking = nextRoundAt !== null || Object.keys(disconnectedUntil).length > 0;
  const now = useNow(ticking ? 250 : null);
  const resultSeconds = isResult && results && nextRoundAt !== null ? secondsUntil(nextRoundAt, now) : null;
  const currentId = room.currentPlayerId;
  const currentReconnect = room.phase === 'playing' && currentId && disconnectedUntil[currentId] !== undefined
    ? secondsUntil(disconnectedUntil[currentId], now)
    : null;
  // 與伺服器 forfeitBet 一致：有牌在手且牌局未結算時離開會輸掉下注
  const leaveForfeits = !!me && me.bet > 0 && me.hand.length > 0
    && (room.phase === 'playing' || room.phase === 'dealer' || (isResult && !results));
  // 牌局在確認框開著時結算完畢，離開已不會輸，收起確認框
  if (confirmingLeave && !leaveForfeits) setConfirmingLeave(false);
  const myBets = split ? [me?.bet ?? 0, split.bet] : [me?.bet ?? 0];

  const requestLeave = () => {
    if (leaveForfeits) setConfirmingLeave(true);
    else onLeaveRoom();
  };
  const cancelLeave = useCallback(() => setConfirmingLeave(false), []);
  const confirmLeave = () => {
    setConfirmingLeave(false);
    onLeaveRoom();
  };

  const phaseText = (() => {
    switch (room.phase) {
      case 'waiting': return '等待開局';
      case 'betting': return broke ? '本局觀戰' : '請下注';
      case 'dealing': return '發牌中…';
      case 'playing': return isMyTurn ? '輪到你了！' : (
        <>
          <span className="truncate min-w-0">{currentName ?? ''}</span>
          <span className="shrink-0">&nbsp;的回合</span>
        </>
      );
      case 'dealer': return '莊家回合…';
      case 'result': return '本局結束！';
      default: return '';
    }
  })();

  const phaseClass = 'col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-1 text-amber-400 font-bold text-[2rem] leading-tight sm:text-[2.5rem] sm:leading-tight flex justify-center min-w-0 whitespace-nowrap overflow-hidden';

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
      <header className={`sticky top-0 z-10 bg-ink/90 backdrop-blur-md border-b border-emerald-900/70 px-3 sm:px-5 ${isResult ? 'pt-1.5 pb-1' : 'py-2'} sm:py-3`}>
        <div className={`max-w-[90rem] mx-auto grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_1fr] items-center gap-x-2 sm:gap-x-4 ${isResult ? 'gap-y-0' : 'gap-y-1'}`}>
          <div className="flex items-center gap-2 sm:gap-4 min-w-0 sm:col-start-1 sm:row-start-1">
            <button
              onClick={requestLeave}
              className={`min-h-11 sm:min-h-[3.25rem] px-3 sm:px-7 sm:text-[1.375rem] text-slate-100 border border-[#4f7f66] hover:bg-emerald-900/40 rounded-lg sm:rounded-xl shrink-0 ${PRESS}`}
            >
              &larr; 離開
            </button>
            <h1 className="text-white font-bold sm:text-2xl whitespace-nowrap sm:pl-5 sm:border-l sm:border-emerald-800/80">
              <span className="sr-only sm:not-sr-only">房間 </span><span className="sm:tracking-wide">{room.id}</span>
            </h1>
            <p className="text-white max-sm:font-bold sm:text-2xl whitespace-nowrap sm:pl-5 sm:border-l sm:border-emerald-800/80">
              <span className="sm:hidden" aria-hidden="true">· </span>第 {room.roundNumber} 局
            </p>
          </div>

          <div className="flex justify-end sm:col-start-3 sm:row-start-1">
            <div className="flex items-center gap-2 sm:gap-11 min-h-11 sm:min-h-[3.25rem] max-sm:pl-1 sm:px-6 sm:rounded-xl sm:border sm:border-[#4f7f66] sm:bg-black/20">
              <span className="hidden sm:inline text-white font-semibold sm:text-2xl max-w-[12rem] truncate">{player.name}</span>
              <span className="text-amber-400 font-bold tabular-nums text-xl sm:text-2xl">${balance.toLocaleString()}</span>
            </div>
          </div>

          {isResult ? (
            <h2 className={phaseClass} aria-live="polite">{phaseText}</h2>
          ) : (
            <p className={phaseClass} aria-live="polite">{phaseText}</p>
          )}
        </div>
      </header>

      {!connected && (
        <div role="status" className="bg-red-600/90 text-white text-sm text-center py-2 px-4">
          連線中斷，正在重新連線…
        </div>
      )}

      <main className={`flex-1 px-3 sm:px-6 pt-3 pb-4 max-w-[90rem] mx-auto w-full flex flex-col gap-4 ${isResult ? 'max-sm:pt-1.5 sm:pt-2 sm:pb-2 sm:gap-2' : 'sm:pt-4 sm:gap-5'}`}>
        <div className={`sm:felt sm:px-12 sm:pt-1 ${isResult ? 'sm:rounded-[50%/34%] lg:px-40 sm:pb-24 sm:gap-2' : 'sm:rounded-[20rem/9rem] lg:px-16 sm:pb-20 sm:gap-3'} flex flex-col ${isResult ? 'gap-2.5' : 'gap-4'}`}>
          <section aria-label="莊家" className={`max-sm:felt max-sm:rounded-2xl max-sm:px-4 ${isResult ? 'max-sm:pt-2 max-sm:pb-1' : 'max-sm:py-4'} flex flex-col items-center ${isResult ? 'gap-1.5' : 'gap-2'} sm:gap-3`}>
            <TableArc tight={isResult} />
            <p className={`px-4 sm:px-9 ${isResult ? 'py-0 sm:py-0.5' : 'py-0.5 sm:py-1'} rounded-full border sm:border-2 border-amber-500/60 sm:border-amber-400/80 bg-black/25 text-amber-200 text-sm ${isResult ? 'sm:text-lg' : 'sm:text-2xl'} font-bold`}>莊家</p>
            {room.dealer?.hand?.length > 0 ? (
              <Hand
                cards={room.dealer.hand}
                value={room.dealer.hidden ? undefined : room.dealer.handValue}
                isDealer
                size={isResult ? 'seat' : 'dealer'}
                dense={isResult}
              />
            ) : (
              <div className="h-[6.25rem] sm:h-40 flex items-center justify-center text-slate-300/70">等待發牌…</div>
            )}
          </section>

          <section aria-label="座位" className={`flex flex-col sm:grid sm:grid-cols-5 ${isResult ? 'gap-2.5' : 'gap-3'} sm:gap-4 ${isResult ? '' : 'sm:mt-2'}`}>
            {room.players.map(p => (
              <PlayerSlot
                key={p.id}
                player={{ ...p, isMe: p.id === player.id }}
                isCurrentPlayer={room.currentPlayerId === p.id}
                result={results?.find(r => r.playerId === p.id)}
                reconnectSeconds={disconnectedUntil[p.id] !== undefined ? secondsUntil(disconnectedUntil[p.id], now) : null}
              />
            ))}

            {Array.from({ length: emptySeats }).map((_, i) => (
              <div
                key={`empty-${i}`}
                className="hidden sm:flex rounded-xl border-2 border-dashed border-white/20 items-center justify-center min-h-[12rem]"
              >
                <span className="text-slate-300/60 text-lg">空位</span>
              </div>
            ))}
            {emptySeats > 0 && (
              <p className={`sm:hidden rounded-xl border border-dashed border-white/20 ${isResult ? 'py-1.5' : 'py-2'} text-center text-slate-400 text-sm`}>
                空位 ×{emptySeats}
              </p>
            )}
          </section>
        </div>

        <section
          aria-label="行動"
          className={myActions ? 'max-sm:mt-auto max-sm:sticky max-sm:bottom-0 max-sm:-mx-3 max-sm:px-3 max-sm:py-3 max-sm:bg-ink/95 max-sm:border-t max-sm:border-emerald-900/70' : ''}
        >
          {room.phase === 'waiting' && (
            <div className="flex flex-col items-center gap-4">
              {broke && rebuyPanel}
              {isHost ? (
                <button
                  onClick={onStartBetting}
                  disabled={!connected}
                  className={`${BIG_BUTTON} sm:min-h-[3.75rem] sm:w-[25.5rem] ${GOLD}`}
                >
                  開始遊戲
                </button>
              ) : (
                <Notice>等待房主開始遊戲…</Notice>
              )}
            </div>
          )}

          {room.phase === 'betting' && me && broke && rebuyPanel}

          {room.phase === 'betting' && me && !broke && !me.isReady && (
            <div className="max-w-xl mx-auto">
              <BetSelector
                minBet={room.settings.minBet}
                maxBet={room.settings.maxBet}
                balance={me.balance}
                onPlaceBet={onPlaceBet}
                disabled={!connected}
              />
            </div>
          )}

          {room.phase === 'betting' && me?.isReady && (
            <div className="text-center">
              <p className="text-green-400 font-bold text-xl mb-2 tabular-nums">已下注: ${me.bet}</p>
              <p className="text-slate-300">等待其他玩家…</p>
            </div>
          )}

          {room.phase === 'dealing' && <Notice>發牌中…</Notice>}

          {myActions && (
            <div className={`grid ${actionCount === 4 ? 'grid-cols-2' : actionCount === 3 ? 'grid-cols-3' : 'grid-cols-2'} sm:flex sm:justify-center gap-2 sm:gap-6`}>
              <button
                onClick={onHit}
                disabled={!connected}
                className={`${ACTION_BUTTON} bg-blue-600 hover:bg-blue-500 text-white shadow-blue-500/25`}
              >
                要牌
              </button>
              <button
                onClick={onStand}
                disabled={!connected}
                className={`${ACTION_BUTTON} ${GOLD}`}
              >
                停牌
              </button>
              {canDouble && (
                <button
                  onClick={onDouble}
                  disabled={!connected}
                  className={`${ACTION_BUTTON} bg-purple-600 hover:bg-purple-500 text-white shadow-purple-500/25`}
                >
                  加倍
                </button>
              )}
              {canSplit && (
                <button
                  onClick={onSplit}
                  disabled={!connected}
                  className={`${ACTION_BUTTON} bg-sky-600 hover:bg-sky-500 text-white shadow-sky-500/25`}
                >
                  分牌
                </button>
              )}
            </div>
          )}

          {room.phase === 'playing' && !isMyTurn && (
            currentReconnect !== null ? (
              <Notice>
                <span data-testid="awaiting-reconnect">{currentName} 斷線了，等待重連（剩 <span className="tabular-nums">{currentReconnect}</span> 秒，逾時移出牌桌）</span>
              </Notice>
            ) : (
              <Notice>{me?.status === 'waiting' ? '本局觀戰中，' : ''}等待 {currentName} 行動中…</Notice>
            )
          )}

          {room.phase === 'dealer' && <Notice>莊家翻牌中…</Notice>}

          {isResult && (
            <div className="flex flex-col items-center gap-4 sm:gap-1.5 text-center">
              {results && results.length > 0 && (
                <div className="w-full max-w-3xl sm:max-w-[47.5rem] rounded-2xl border border-emerald-900/70 sm:border-[#4f7f66] bg-[#0e231c] sm:bg-black/20 px-4 py-2 sm:px-6 sm:py-2">
                  <h3 className="flex items-center gap-3 text-amber-200 font-bold text-[1.375rem] sm:text-[1.625rem] sm:leading-8 mb-1 sm:mb-0.5">
                    <span aria-hidden="true" className="flex-1 h-px bg-amber-500/40" />
                    本局結果
                    <span aria-hidden="true" className="flex-1 h-px bg-amber-500/40" />
                  </h3>
                  <ul className="flex flex-col justify-center gap-0">
                    {results.map(result => (
                      <li key={result.playerId} className={`px-4 py-0.5 leading-7 sm:py-0 tabular-nums text-lg font-bold sm:text-2xl sm:leading-8 ${outcomeTone(result.outcome)}`}>
                        {result.playerName}: {OUTCOME_TEXT[result.outcome] ?? result.outcome}
                        {result.payout !== 0 && ` (${result.payout > 0 ? '+' : '-'}$${Math.abs(result.payout)})`}
                        {result.hands && (
                          <span className="block text-sm sm:text-base font-semibold text-slate-300">
                            {result.hands.map((h, i) => `第 ${i + 1} 手 ${h.handValue > 21 ? '爆牌' : h.handValue} ${OUTCOME_TEXT[h.outcome] ?? h.outcome}`).join(' · ')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {broke && rebuyPanel}

              {isHost && results && (
                <button
                  onClick={onStartBetting}
                  disabled={!connected}
                  className={`${BIG_BUTTON} w-full max-sm:min-h-[3.25rem] max-sm:text-[1.75rem] sm:w-[25.5rem] sm:min-h-[3.75rem] sm:text-3xl ${GOLD}`}
                >
                  下一局
                </button>
              )}

              {resultSeconds !== null && (
                <p data-testid="next-round-countdown" aria-live="off" className="text-slate-200 sm:text-lg tabular-nums">
                  {resultSeconds > 0
                    ? <>結果保留 <span className="text-amber-300 font-bold">{resultSeconds}</span> 秒，之後回到開局前</>
                    : '正在回到開局前…'}
                </p>
              )}

              {!isHost && <p className="text-slate-300">等待房主開始下一局…</p>}
            </div>
          )}
        </section>
      </main>

      {confirmingLeave && (
        <LeaveConfirmDialog bets={myBets} onCancel={cancelLeave} onConfirm={confirmLeave} />
      )}

      <footer className="border-t border-emerald-900/70 px-4 py-3 sm:py-2">
        <p className="max-w-[90rem] mx-auto text-center text-xs sm:text-xl text-slate-400 sm:text-slate-200 tabular-nums">
          下注 ${room.settings.minBet} – ${room.settings.maxBet} · 玩家 {room.players.length}/{room.settings.maxPlayers} · 牌組 {room.settings.numDecks} 副
        </p>
      </footer>
    </div>
  );
}
