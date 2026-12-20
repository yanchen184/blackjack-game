/**
 * 牌局中離開前的確認框：離開會輸掉本局下注。
 */

import { useEffect, useId, useRef } from 'react';

interface LeaveConfirmDialogProps {
  /** 每一手的下注；分牌時有兩筆。 */
  bets: number[];
  onCancel: () => void;
  onConfirm: () => void;
}

const BUTTON = 'min-h-12 flex-1 px-4 rounded-xl font-bold text-lg active:scale-[0.98] transition-transform duration-100 motion-reduce:transition-none';

export default function LeaveConfirmDialog({ bets, onCancel, onConfirm }: LeaveConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  const total = bets.reduce((sum, bet) => sum + bet, 0);

  useEffect(() => {
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const detail = bets.length > 1
    ? `你分了牌，兩手 ${bets.map(b => `$${b}`).join('＋')} 都會判輸，共輸掉 $${total}。`
    : `本局下注 $${total} 會直接判輸。`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-4" onClick={onCancel}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onClick={e => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-[#4f7f66] bg-[#0e231c] p-5 sm:p-6 shadow-2xl"
      >
        <h2 id={titleId} className="text-white font-bold text-xl sm:text-2xl">牌局進行中，確定離開？</h2>
        <p id={descId} className="mt-2 text-amber-200 sm:text-lg">{detail}</p>
        <div className="mt-5 flex gap-3">
          <button ref={cancelRef} onClick={onCancel} className={`${BUTTON} bg-amber-500 hover:bg-amber-400 text-slate-900`}>
            留下來
          </button>
          <button onClick={onConfirm} className={`${BUTTON} border border-red-400/70 text-red-200 hover:bg-red-900/40`}>
            確認離開
          </button>
        </div>
      </div>
    </div>
  );
}
