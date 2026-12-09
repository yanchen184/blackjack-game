/** 伺服器 ERROR 訊息（worker/ 內的英文字串）對應的畫面文字；沒列到的原樣顯示。 */
const ERROR_TEXT: Record<string, string> = {
  'Already in room': '你已經在房間裡了',
  'Balance is enough to play': '餘額足夠下注，不需要重領',
  'Bet must be a whole number': '下注金額必須是整數',
  'Can only double on first two cards': '只有前兩張牌時可以加倍',
  'Cannot hit': '現在不能要牌',
  'Already split': '這局已經分過牌了',
  'Can only split a pair': '只有兩張同點數的牌可以分牌',
  'Insufficient balance to split': '餘額不足，不能分牌',
  'Game in progress, wait for next round': '牌局進行中，請等這局結束再加入',
  'Insufficient balance to double': '餘額不足，不能加倍',
  'Insufficient balance': '餘額不足',
  'Invalid room settings': '房間設定不正確',
  'Need at least 1 player': '至少要 1 位玩家才能開始',
  'No player can cover the minimum bet': '沒有玩家付得起最低注，先重領籌碼再開局',
  'Not your turn': '還沒輪到你',
  'Not in betting phase': '現在不是下注時間',
  'Not in playing phase': '現在不能行動',
  'Not in result phase': '這局還沒結束',
  'Player not in room': '你不在這個房間',
  'Player storage unavailable': '玩家資料暫時無法存取，請稍後再試',
  'Room is full': '房間已滿',
  'Round in progress': '牌局進行中',
  'Please login first': '請先登入',
  'Login failed': '登入失敗，請重新整理再試',
  'Not in a room': '你不在房間裡',
  'Room not found': '找不到這個房間',
};

export function errorText(message: string | undefined): string {
  if (!message) return '發生未知錯誤';
  const range = /^Bet must be between (\d+) and (\d+)$/.exec(message);
  if (range) return `下注金額要在 $${range[1]} 到 $${range[2]} 之間`;
  return ERROR_TEXT[message] ?? message;
}
