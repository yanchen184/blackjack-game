/**
 * 座位卡：桌機為直式卡片；手機上自己的座位放大，其他玩家精簡成一列。
 */

import type { Player, GameResult, Card } from '../types';
import Hand from './Hand';

interface PlayerSlotProps {
  player: Player;
  isCurrentPlayer: boolean;
  result?: GameResult;
  /** 斷線保留中的剩餘秒數；連線中為 null。 */
  reconnectSeconds?: number | null;
}

const STATUS: Record<string, { text: string; tone: string }> = {
  waiting: { text: '等待中', tone: 'bg-white/10 text-slate-300' },
  ready: { text: '已下注', tone: 'bg-green-500/15 text-green-300' },
  betting: { text: '下注中…', tone: 'bg-amber-500/15 text-amber-300' },
  playing: { text: '遊戲中', tone: 'bg-green-500/15 text-green-300' },
  stand: { text: '停牌', tone: 'bg-white/10 text-slate-200' },
  bust: { text: '爆牌！', tone: 'bg-red-500/20 text-red-300' },
  blackjack: { text: '21點！', tone: 'bg-amber-500/20 text-amber-300' },
  doubled: { text: '加倍', tone: 'bg-purple-500/20 text-purple-300' }
};

const RESULT_LABEL: Record<string, string> = {
  win: '勝',
  lose: '敗',
  push: '平手',
  blackjack: '21點',
  bust: '爆牌'
};

function isWin(outcome?: string): boolean {
  return outcome === 'win' || outcome === 'blackjack';
}

function isLoss(outcome?: string): boolean {
  return outcome === 'lose' || outcome === 'bust';
}

function money(amount: number): string {
  return `$${Math.abs(amount).toLocaleString()}`;
}

interface SeatHand {
  cards: Card[];
  value: number;
}

function SplitHands({ hands, activeHand, highlight, me }: {
  hands: SeatHand[];
  activeHand: number;
  highlight: boolean;
  me: boolean;
}) {
  return (
    <div className={`flex flex-wrap justify-center gap-2 sm:flex-nowrap sm:gap-1 ${me ? '' : 'max-sm:ml-auto max-sm:flex-col max-sm:gap-1'}`}>
      {hands.map((hand, index) => {
        const active = highlight && index === activeHand;
        return (
          <div
            key={index}
            data-testid={`split-hand-${index}`}
            data-active={active}
            className={`flex flex-col items-center gap-0.5 rounded-lg min-w-0 px-0.5 pb-1 ring-2 ${active ? 'ring-green-400' : 'ring-transparent'}`}
          >
            <span className={`text-xs font-bold ${active ? 'text-green-300' : 'text-slate-300'}`}>第 {index + 1} 手</span>
            <Hand
              cards={hand.cards}
              value={hand.value}
              size={me ? 'seat' : 'compact'}
              inlineOnMobile={!me}
              dense
              split
            />
          </div>
        );
      })}
    </div>
  );
}

function resultBadge(result: GameResult) {
  const tone = isWin(result.outcome)
    ? 'bg-green-600/30 text-green-300'
    : isLoss(result.outcome)
    ? 'bg-red-600/30 text-red-300'
    : 'bg-white/10 text-slate-200';
  const payout = result.payout === 0 ? '' : ` ${result.payout > 0 ? '+' : '−'}${money(result.payout)}`;
  return { text: `${RESULT_LABEL[result.outcome] ?? result.outcome}${payout}`, tone };
}

export default function PlayerSlot({ player, isCurrentPlayer, result, reconnectSeconds = null }: PlayerSlotProps) {
  const me = !!player.isMe;
  const status = player.status === 'betting' && player.isReady ? STATUS.ready : STATUS[player.status];
  const split = player.splitHand ?? null;
  const totalBet = player.bet + (split?.bet ?? 0);
  const offline = reconnectSeconds !== null;
  const offlineBadge = offline
    ? { text: `${isCurrentPlayer ? '等待重連' : '斷線中'} ${reconnectSeconds} 秒`, tone: 'bg-orange-500/25 text-orange-200 ring-1 ring-orange-400/60' }
    : null;
  const badge = offlineBadge ?? (result ? resultBadge(result) : split && player.status !== 'waiting' ? { text: '分牌', tone: 'bg-sky-500/20 text-sky-200' } : status);

  const frame = offline
    ? 'border-orange-400/80 border-dashed'
    : isCurrentPlayer
    ? 'border-green-400 current-player-glow'
    : isWin(result?.outcome) && me
    ? 'border-green-500'
    : isLoss(result?.outcome)
    ? 'border-red-500/80'
    : me
    ? 'border-green-500/60'
    : 'border-white/15';

  const dense = !!result;

  const meRow = 'max-sm:justify-center max-sm:gap-x-0 max-sm:divide-x max-sm:divide-white/30 max-sm:[&>*]:px-3';
  const otherRow = dense
    ? 'max-sm:flex max-sm:flex-col max-sm:gap-y-0 max-sm:items-start max-sm:min-w-0 max-sm:max-w-[9rem] max-sm:pr-3 max-sm:border-r max-sm:border-white/25'
    : 'max-sm:grid max-sm:min-w-0 max-sm:flex-1 max-sm:grid-cols-[minmax(0,1fr)_auto] max-sm:items-baseline max-sm:gap-y-0 max-sm:gap-x-2';
  const badgeClass = badge
    ? `rounded-md px-2 py-1 ${me ? '' : 'max-sm:py-0.5'} ${dense ? 'sm:py-0.5' : ''} text-center text-sm sm:text-base font-bold whitespace-nowrap tabular-nums ${badge.tone}`
    : '';

  const flash = isWin(result?.outcome) ? 'win-flash' : isLoss(result?.outcome) ? 'lose-flash' : '';

  return (
    <div className={`relative flex flex-col items-center ${me ? 'order-first sm:order-none' : ''}`}>
      <article
        className={`w-full sm:flex-1 rounded-xl border-2 bg-[#05251a]/90 p-2.5 sm:px-3 flex gap-2 ${dense ? 'sm:pt-2 sm:pb-2 sm:gap-1' : 'sm:pt-2.5 sm:pb-3 sm:gap-1.5'} ${
          me ? 'flex-col' : 'max-sm:items-center max-sm:py-1 sm:flex-col'
        } ${frame} ${offline ? 'opacity-80' : flash}`}
      >
        <div className={`flex min-w-0 gap-x-2 gap-y-1 ${me ? `flex-wrap items-center sm:flex-col sm:items-stretch ${dense ? meRow : ''}` : `${otherRow} sm:flex-col sm:items-stretch`}`}>
          <p className={`text-center font-bold text-white truncate max-sm:text-left ${me ? '' : 'max-sm:text-sm'} ${dense ? 'sm:text-lg' : 'sm:text-xl'}`} title={player.name}>
            <span>{player.name}</span>
            {me && <span className="ml-1 text-slate-200">(你)</span>}
          </p>

          <div className="flex items-center justify-center gap-2 max-sm:justify-start">
            {isCurrentPlayer && (
              <span className={`${me ? '' : 'max-sm:hidden'} px-2 py-0.5 rounded-md bg-green-500 text-slate-900 text-xs sm:text-sm font-bold whitespace-nowrap`}>回合</span>
            )}
            {isCurrentPlayer && <span className="hidden sm:inline text-white/30" aria-hidden="true">|</span>}
            <span className={`text-amber-400 font-bold tabular-nums ${me ? '' : 'max-sm:text-sm'} ${dense ? 'sm:text-base' : 'sm:text-lg'}`}>${player.balance.toLocaleString()}</span>
          </div>

          {totalBet > 0 && (
            <p className={`${me ? '' : 'max-sm:col-start-2'} rounded-md sm:bg-white/10 ${dense ? 'sm:py-0.5' : 'sm:py-1'} text-center ${me ? 'text-sm' : 'text-xs sm:text-sm'} sm:text-base text-slate-200 whitespace-nowrap max-sm:text-left tabular-nums`}>
              下注 ${totalBet}
            </p>
          )}
        </div>

        {split && (
          <SplitHands
            hands={[
              { cards: player.hand, value: player.handValue },
              { cards: split.hand, value: split.handValue }
            ]}
            activeHand={player.activeHand ?? 0}
            highlight={isCurrentPlayer}
            me={me}
          />
        )}

        {!split && player.hand?.length > 0 && (
          <Hand
            cards={player.hand}
            value={player.handValue}
            size={me ? 'seat' : 'compact'}
            inlineOnMobile={!me}
            dense={dense}
            className={me || dense ? '' : 'max-sm:ml-auto'}
            aside={me && result && badge && !offline ? <p className={`${badgeClass} max-sm:rounded-full max-sm:px-6 max-sm:text-lg max-sm:py-0 max-sm:leading-7 max-sm:border-2 max-sm:border-green-500/60`}>{badge.text}</p> : undefined}
          />
        )}

        {badge && (
          <p
            data-testid={offline ? 'reconnect-badge' : undefined}
            className={`${badgeClass} ${
              me && !offline ? (!split && (result || player.status === 'playing') ? 'max-sm:hidden' : '') : 'max-sm:ml-auto max-sm:shrink-0'
            }`}
          >
            {badge.text}
          </p>
        )}
      </article>

      {totalBet > 0 && (
        <span
          className={`hidden sm:flex absolute top-full left-1/2 -translate-x-1/2 rounded-full items-center justify-center font-bold text-white ${dense ? 'mt-1 w-11 h-11 text-xs border-[3px]' : 'mt-1.5 w-14 h-14 text-sm border-4'} border-dashed border-white/80 shadow-lg shadow-black/50 bg-amber-600 data-[win=true]:bg-green-600`}
          data-win={isWin(result?.outcome)}
          aria-hidden="true"
        >
          ${totalBet}
        </span>
      )}
    </div>
  );
}
