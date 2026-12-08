/**
 * Player Slot Component
 * Version: 1.0.0
 */

import type { Player, GameResult } from '../types';
import Hand from './Hand';

interface PlayerSlotProps {
  player: Player;
  isCurrentPlayer: boolean;
  result?: GameResult;
}

export default function PlayerSlot({ player, isCurrentPlayer, result }: PlayerSlotProps) {
  const getStatusBadge = () => {
    switch (player.status) {
      case 'waiting':
        return <span className="text-slate-400">等待中</span>;
      case 'betting':
        return player.isReady
          ? <span className="text-green-400">已下注</span>
          : <span className="text-amber-400">下注中…</span>;
      case 'playing':
        return <span className="text-blue-400">遊戲中</span>;
      case 'stand':
        return <span className="text-green-400">停牌</span>;
      case 'bust':
        return <span className="text-red-400">爆牌！</span>;
      case 'blackjack':
        return <span className="text-amber-400 font-bold">21點！</span>;
      case 'doubled':
        return <span className="text-purple-400">加倍</span>;
      default:
        return null;
    }
  };

  const getResultBadge = () => {
    if (!result) return null;

    const colors: Record<string, string> = {
      win: 'bg-green-500/20 text-green-400 border-green-500/50',
      lose: 'bg-red-500/20 text-red-400 border-red-500/50',
      push: 'bg-slate-500/20 text-slate-400 border-slate-500/50',
      blackjack: 'bg-amber-500/20 text-amber-400 border-amber-500/50',
      bust: 'bg-red-500/20 text-red-400 border-red-500/50'
    };

    const labels: Record<string, string> = {
      win: '贏了',
      lose: '輸了',
      push: '平手',
      blackjack: '21點！',
      bust: '爆牌'
    };

    return (
      <div className={`px-3 py-1 rounded border ${colors[result.outcome]} font-bold text-sm`}>
        {labels[result.outcome]}
        {result.payout !== 0 && (
          <span className="ml-2">
            {result.payout > 0 ? '+' : ''}{result.payout}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      className={`bg-slate-800/60 rounded-xl p-4 border transition-all ${
        isCurrentPlayer
          ? 'border-green-500 current-player-glow'
          : player.isMe
          ? 'border-amber-500/50'
          : 'border-slate-700'
      } ${result?.outcome === 'win' || result?.outcome === 'blackjack' ? 'win-flash' : ''} ${
        result?.outcome === 'lose' || result?.outcome === 'bust' ? 'lose-flash' : ''
      }`}
    >
      {/* Header */}
      <div className="flex justify-between items-center gap-2 mb-3">
        <div className="flex items-center gap-1 min-w-0">
          <span
            className={`font-bold truncate ${player.isMe ? 'text-amber-400' : 'text-white'}`}
            title={player.name}
          >
            {player.name}
          </span>
          {player.isMe && <span className="text-xs text-amber-400 shrink-0">(你)</span>}
          {isCurrentPlayer && (
            <span className="text-xs px-2 py-0.5 ml-1 bg-green-500/20 text-green-400 rounded shrink-0 whitespace-nowrap">
              回合
            </span>
          )}
        </div>
        <span className="text-amber-400 font-bold text-sm shrink-0">
          ${player.balance.toLocaleString()}
        </span>
      </div>

      {/* Bet */}
      {player.bet > 0 && (
        <div className="mb-3 text-center">
          <span className="text-slate-400 text-xs">下注: </span>
          <span className="text-amber-400 font-bold">${player.bet}</span>
        </div>
      )}

      {/* Hand */}
      {player.hand?.length > 0 && (
        <div className="mb-3">
          <Hand
            cards={player.hand}
            value={player.handValue}
            size="sm"
          />
        </div>
      )}

      {/* Status / Result */}
      <div className="text-center text-sm">
        {result ? getResultBadge() : getStatusBadge()}
      </div>
    </div>
  );
}
