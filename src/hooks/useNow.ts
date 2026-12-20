import { useLayoutEffect, useState } from 'react';

/** 回傳目前時間；intervalMs 為 null 時不更新。 */
export function useNow(intervalMs: number | null): number {
  const [now, setNow] = useState(() => Date.now());

  // layout effect：開始計時的第一格在繪製前就換成現在時間，不會閃過過期秒數
  useLayoutEffect(() => {
    if (intervalMs === null) return undefined;
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);

  return now;
}

/** 距離 deadline 還剩幾秒（無條件進位，最小 0）。 */
export function secondsUntil(deadline: number, now: number): number {
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
