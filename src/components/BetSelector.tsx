/**
 * Bet Selector Component
 * Version: 1.0.0
 */

import { useState } from 'react';

interface BetSelectorProps {
  minBet: number;
  maxBet: number;
  balance: number;
  onPlaceBet: (amount: number) => void;
  disabled?: boolean;
}

const CHIP_VALUES = [10, 25, 50, 100, 500];

const CHIP_COLORS: Record<number, string> = {
  10: 'from-blue-500 to-blue-600 border-blue-400',
  25: 'from-green-500 to-green-600 border-green-400',
  50: 'from-orange-500 to-orange-600 border-orange-400',
  100: 'from-gray-700 to-gray-800 border-gray-500',
  500: 'from-purple-500 to-purple-600 border-purple-400'
};

export default function BetSelector({ minBet, maxBet, balance, onPlaceBet, disabled = false }: BetSelectorProps) {
  const [selectedAmount, setSelectedAmount] = useState(minBet);

  const handleChipClick = (value: number) => {
    const newAmount = Math.min(selectedAmount + value, maxBet, balance);
    setSelectedAmount(newAmount);
  };

  const handleClear = () => {
    setSelectedAmount(minBet);
  };

  const handlePlaceBet = () => {
    if (selectedAmount >= minBet && selectedAmount <= balance) {
      onPlaceBet(selectedAmount);
    }
  };

  return (
    <div className="bg-[#0e231c] rounded-2xl p-4 sm:p-6 border border-emerald-900/70">
      <h3 className="text-white font-bold text-lg mb-4 text-center">選擇下注金額</h3>

      {/* Current bet display */}
      <div className="text-center mb-6">
        <p className="text-slate-400 text-sm mb-1">目前下注</p>
        <p className="text-4xl font-bold text-amber-400">${selectedAmount}</p>
        <p className="text-slate-500 text-xs mt-1">
          最低: ${minBet} • 最高: ${maxBet}
        </p>
      </div>

      {/* Chips */}
      <div className="flex flex-wrap justify-center gap-3 mb-6">
        {CHIP_VALUES.map(value => (
          <button
            key={value}
            onClick={() => handleChipClick(value)}
            disabled={disabled || selectedAmount + value > balance}
            className={`w-14 h-14 rounded-full bg-gradient-to-br ${CHIP_COLORS[value]} border-2 flex items-center justify-center text-white font-bold text-sm shadow-lg transform transition-all hover:scale-110 active:scale-95 motion-reduce:transform-none disabled:opacity-30 disabled:cursor-not-allowed chip-bounce`}
          >
            ${value}
          </button>
        ))}
      </div>

      {/* Actions */}
      <div className="flex gap-3">
        <button
          onClick={handleClear}
          disabled={disabled}
          className="flex-1 min-h-12 py-3 border border-emerald-800/80 hover:bg-emerald-900/40 text-slate-200 rounded-lg transition-all disabled:opacity-50"
        >
          清除
        </button>
        <button
          onClick={handlePlaceBet}
          disabled={disabled || selectedAmount < minBet || selectedAmount > balance}
          className="flex-1 min-h-12 py-3 tabular-nums bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-900 font-bold rounded-lg transition-all disabled:opacity-50"
        >
          下注 ${selectedAmount}
        </button>
      </div>

      {/* Balance */}
      <p className="text-center text-slate-500 text-sm mt-4">
        餘額: <span className="text-amber-400 font-bold">${balance.toLocaleString()}</span>
      </p>
    </div>
  );
}
