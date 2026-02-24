/**
 * Hand Component - Display a hand of cards
 * Version: 1.0.0
 */

import type { Card as CardType } from '../types';
import Card from './Card';

interface HandProps {
  cards: CardType[];
  value?: number;
  label?: string;
  isDealer?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export default function Hand({ cards, value, label, isDealer = false, size = 'md', className = '' }: HandProps) {
  return (
    <div className={`flex flex-col items-center ${className}`}>
      {label && (
        <p className="text-slate-400 text-sm mb-2">{label}</p>
      )}

      <div className="flex items-center gap-1">
        {cards.map((card, index) => (
          <div
            key={card.hidden ? `hidden-${index}` : `${card.suit}-${card.rank}-${index}`}
            className="transition-transform hover:-translate-y-1"
            style={{ marginLeft: index > 0 ? (size === 'sm' ? '-20px' : '-30px') : 0 }}
          >
            <Card card={card} size={size} />
          </div>
        ))}
      </div>

      {value !== undefined && (
        <div className={`mt-2 px-3 py-1 rounded-full text-sm font-bold ${
          value > 21
            ? 'bg-red-500/20 text-red-400'
            : value === 21
            ? 'bg-amber-500/20 text-amber-400'
            : 'bg-slate-700 text-white'
        }`}>
          {value > 21 ? 'BUST' : value}
          {cards.length === 2 && value === 21 && !isDealer && (
            <span className="ml-1 text-amber-400">BJ!</span>
          )}
        </div>
      )}
    </div>
  );
}
