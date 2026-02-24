/**
 * Card Component
 * Version: 1.0.0
 */

import type { Card as CardType } from '../types';

interface CardProps {
  card: CardType;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export default function Card({ card, size = 'md', className = '' }: CardProps) {
  const sizeClasses = {
    sm: 'w-12 h-16 text-sm',
    md: 'w-16 h-24 text-lg',
    lg: 'w-20 h-28 text-xl'
  };

  if (card.hidden) {
    return (
      <div className={`${sizeClasses[size]} rounded-lg bg-gradient-to-br from-blue-900 to-blue-700 border-2 border-blue-500 shadow-lg flex items-center justify-center ${className}`}>
        <div className="text-blue-400 text-2xl">?</div>
      </div>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';

  return (
    <div className={`${sizeClasses[size]} rounded-lg bg-white shadow-lg border border-slate-200 flex flex-col items-center justify-center p-1 ${className}`}>
      <span className={`font-bold ${isRed ? 'text-red-500' : 'text-slate-900'}`}>
        {card.rank}
      </span>
      <span className={`${size === 'sm' ? 'text-lg' : 'text-2xl'} ${isRed ? 'text-red-500' : 'text-slate-900'}`}>
        {card.symbol}
      </span>
    </div>
  );
}
