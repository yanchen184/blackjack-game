/**
 * 撲克牌：角標加中央花色；蓋牌為藍色網格。尺寸依手機／桌機切換。
 */

import type { Card as CardType } from '../types';

export type CardSize = 'compact' | 'seat' | 'dealer';

interface CardProps {
  card: CardType;
  size?: CardSize;
  /** 桌機改用小牌（結算時座位牌） */
  dense?: boolean;
  className?: string;
}

const MOBILE_BOX: Record<CardSize, string> = {
  compact: 'w-7 h-9 rounded',
  seat: 'w-[4.5rem] h-[6.25rem] rounded-lg',
  dealer: 'w-[4.5rem] h-[6.25rem] rounded-lg'
};

const DESKTOP_BOX: Record<CardSize, string> = {
  compact: 'sm:w-[4.25rem] sm:h-24 sm:rounded-lg',
  seat: 'sm:w-[4.25rem] sm:h-24',
  dealer: 'sm:w-28 sm:h-40 sm:rounded-xl'
};

const MOBILE_CORNER: Record<CardSize, string> = {
  compact: 'text-[0.6rem]',
  seat: 'text-xl',
  dealer: 'text-xl'
};

const DESKTOP_CORNER: Record<CardSize, string> = {
  compact: 'sm:text-xl',
  seat: 'sm:text-xl',
  dealer: 'sm:text-3xl'
};

const MOBILE_PIP: Record<CardSize, string> = {
  compact: 'text-sm',
  seat: 'text-4xl',
  dealer: 'text-4xl'
};

const DESKTOP_PIP: Record<CardSize, string> = {
  compact: 'sm:text-4xl',
  seat: 'sm:text-4xl',
  dealer: 'sm:text-6xl'
};

const DENSE = { box: 'sm:w-[3.25rem] sm:h-[4.5rem] sm:rounded-md', corner: 'sm:text-base', pip: 'sm:text-2xl' };
const DENSE_MOBILE = { box: 'w-[4.25rem] h-[5.375rem] rounded-lg', corner: 'text-lg', pip: 'text-3xl' };

export default function Card({ card, size = 'seat', dense = false, className = '' }: CardProps) {
  const small = dense && size !== 'compact';
  const box = `${small ? DENSE_MOBILE.box : MOBILE_BOX[size]} ${dense ? DENSE.box : DESKTOP_BOX[size]}`;
  const corner = `${small ? DENSE_MOBILE.corner : MOBILE_CORNER[size]} ${dense ? DENSE.corner : DESKTOP_CORNER[size]}`;
  const pip = `${small ? DENSE_MOBILE.pip : MOBILE_PIP[size]} ${dense ? DENSE.pip : DESKTOP_PIP[size]}`;

  if (card.hidden) {
    return (
      <div
        className={`${box} card-back border-2 border-slate-100 shadow-lg shadow-black/40 ${className}`}
        aria-label="蓋著的牌"
        role="img"
      />
    );
  }

  const tone = card.suit === 'hearts' || card.suit === 'diamonds' ? 'text-red-600' : 'text-slate-900';
  const bottomCorner = size === 'compact' ? 'max-sm:hidden' : '';

  return (
    <div
      className={`${box} relative bg-white border border-slate-300 shadow-lg shadow-black/40 font-bold leading-none ${tone} ${className}`}
      aria-label={`${card.symbol}${card.rank}`}
      role="img"
    >
      <span className={`absolute left-1 top-1 sm:left-1.5 sm:top-1.5 ${corner}`} aria-hidden="true">{card.rank}</span>
      <span className={`absolute inset-0 flex items-center justify-center ${pip}`} aria-hidden="true">{card.symbol}</span>
      <span className={`absolute right-1 bottom-1 sm:right-1.5 sm:bottom-1.5 rotate-180 ${corner} ${bottomCorner}`} aria-hidden="true">{card.rank}</span>
    </div>
  );
}
