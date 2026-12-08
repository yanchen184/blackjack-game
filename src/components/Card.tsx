/**
 * 撲克牌：角標加中央花色；蓋牌為藍色網格。尺寸依手機／桌機切換。
 */

import type { Card as CardType } from '../types';

export type CardSize = 'compact' | 'seat' | 'dealer';

interface CardProps {
  card: CardType;
  size?: CardSize;
  className?: string;
}

const BOX: Record<CardSize, string> = {
  compact: 'w-9 h-[3.25rem] sm:w-[4.25rem] sm:h-24 rounded-md sm:rounded-lg',
  seat: 'w-[4.5rem] h-[6.25rem] sm:w-[4.25rem] sm:h-24 rounded-lg',
  dealer: 'w-[4.5rem] h-[6.25rem] sm:w-28 sm:h-40 rounded-lg sm:rounded-xl'
};

const CORNER: Record<CardSize, string> = {
  compact: 'text-[0.7rem] sm:text-xl',
  seat: 'text-xl',
  dealer: 'text-xl sm:text-3xl'
};

const PIP: Record<CardSize, string> = {
  compact: 'text-base sm:text-4xl',
  seat: 'text-4xl',
  dealer: 'text-4xl sm:text-6xl'
};

export default function Card({ card, size = 'seat', className = '' }: CardProps) {
  if (card.hidden) {
    return (
      <div
        className={`${BOX[size]} card-back border-2 border-slate-100 shadow-lg shadow-black/40 ${className}`}
        aria-label="蓋著的牌"
        role="img"
      />
    );
  }

  const tone = card.suit === 'hearts' || card.suit === 'diamonds' ? 'text-red-600' : 'text-slate-900';

  return (
    <div
      className={`${BOX[size]} relative bg-white border border-slate-300 shadow-lg shadow-black/40 font-bold leading-none ${tone} ${className}`}
      aria-label={`${card.symbol}${card.rank}`}
      role="img"
    >
      <span className={`absolute left-1 top-1 sm:left-1.5 sm:top-1.5 ${CORNER[size]}`} aria-hidden="true">{card.rank}</span>
      <span className={`absolute inset-0 flex items-center justify-center ${PIP[size]}`} aria-hidden="true">{card.symbol}</span>
      <span className={`absolute right-1 bottom-1 sm:right-1.5 sm:bottom-1.5 rotate-180 ${CORNER[size]}`} aria-hidden="true">{card.rank}</span>
    </div>
  );
}
