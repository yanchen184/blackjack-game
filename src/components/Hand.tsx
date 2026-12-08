/**
 * 手牌：疊牌間距依張數調整，點數膠囊壓在牌底（inline 時放在右側）。
 */

import type { CSSProperties, ReactNode } from 'react';
import type { Card as CardType } from '../types';
import Card, { type CardSize } from './Card';

interface HandProps {
  cards: CardType[];
  value?: number;
  isDealer?: boolean;
  size?: CardSize;
  /** 手機上牌與點數橫排（精簡座位列用）；桌機一律直排。 */
  inlineOnMobile?: boolean;
  /** 結算用小牌；手機上牌不疊、點數放牌下 */
  dense?: boolean;
  /** 手機上與點數同列顯示的內容（結算徽章） */
  aside?: ReactNode;
  className?: string;
}

function overlap(size: CardSize, count: number): string {
  if (size === 'dealer') return count <= 3 ? '0.75rem' : '-2.5rem';
  if (count <= 2) return '-0.25rem';
  if (count === 3) return '-1.25rem';
  return '-2rem';
}

function pillTone(value: number): string {
  if (value > 21) return 'border-red-500 text-red-300';
  if (value === 21) return 'border-amber-300 text-amber-300';
  return 'border-amber-500 text-white';
}

export default function Hand({ cards, value, isDealer = false, size = 'seat', inlineOnMobile = false, dense = false, aside, className = '' }: HandProps) {
  const spread = dense && !inlineOnMobile;
  const step = spread ? 'max-sm:ml-2 sm:ml-[var(--overlap)]' : dense ? 'max-sm:ml-1 sm:ml-[var(--overlap)]' : 'ml-[var(--overlap)]';

  return (
    <div className={`flex flex-col items-center ${inlineOnMobile ? 'max-sm:flex-row max-sm:gap-2' : ''} ${className}`}>
      <div className="flex items-center" style={{ '--overlap': overlap(size, cards.length) } as CSSProperties}>
        {cards.map((card, index) => (
          <div
            key={card.hidden ? `hidden-${index}` : `${card.suit}-${card.rank}-${index}`}
            className={index > 0 ? step : ''}
          >
            <Card card={card} size={size} dense={dense} />
          </div>
        ))}
      </div>

      <div className={`flex items-center gap-3 ${spread ? 'max-sm:mt-1' : ''}`}>
      {value !== undefined && (
        <div
          className={`${inlineOnMobile ? 'max-sm:min-w-[2.5rem] max-sm:px-2 max-sm:text-sm' : spread ? 'text-lg max-sm:leading-6 max-sm:py-0' : '-mt-3 text-lg'} ${dense ? 'sm:-mt-2 sm:text-lg sm:py-0' : 'sm:-mt-3 sm:text-xl'} relative z-[1] min-w-[3.5rem] px-3 py-0.5 rounded-full border-2 bg-[#06241a] text-center font-bold tabular-nums ${pillTone(value)}`}
        >
          {value > 21 ? '爆牌' : value}
          {cards.length === 2 && value === 21 && !isDealer && (
            <span className="ml-1 text-sm">21點!</span>
          )}
        </div>
      )}
      {aside && <div className="sm:hidden">{aside}</div>}
      </div>
    </div>
  );
}
