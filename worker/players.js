/**
 * 玩家餘額與戰績，存在 Durable Object storage 的 `player:<id>`。
 */

export const DEFAULT_BALANCE = 1000;

/** 轉成前端要的戰績欄位（儲存用 draws，前端用 pushes）。 */
export function toClientStats(stats = {}) {
  return {
    totalGames: stats.totalGames || 0,
    wins: stats.wins || 0,
    losses: stats.losses || 0,
    pushes: stats.draws || 0,
    blackjacks: stats.blackjacks || 0,
    biggestWin: stats.biggestWin || 0,
    rebuys: stats.rebuys || 0,
  };
}

/** 把一筆 calculateResults 的結果加進戰績。 */
export function addRoundToStats(stats = {}, { outcome, payout }) {
  const won = outcome === 'win' || outcome === 'blackjack';
  const lost = outcome === 'lose' || outcome === 'bust';
  return {
    totalGames: (stats.totalGames || 0) + 1,
    wins: (stats.wins || 0) + (won ? 1 : 0),
    losses: (stats.losses || 0) + (lost ? 1 : 0),
    draws: (stats.draws || 0) + (outcome === 'push' ? 1 : 0),
    blackjacks: (stats.blackjacks || 0) + (outcome === 'blackjack' ? 1 : 0),
    biggestWin: Math.max(stats.biggestWin || 0, payout),
    rebuys: stats.rebuys || 0,
  };
}

export class PlayerStore {
  /**
   * @param {DurableObjectStorage} storage
   * @param {() => boolean} unavailable 回 true 時所有讀寫丟錯（測試模擬儲存故障用）
   */
  constructor(storage, unavailable = () => false) {
    this.storage = storage;
    this.unavailable = unavailable;
  }

  key(id) {
    if (this.unavailable()) throw new Error('Player storage unavailable');
    return `player:${id}`;
  }

  /** 讀取玩家；不存在時以預設餘額建立。 */
  async login(id, name) {
    const key = this.key(id);
    const now = new Date().toISOString();
    const existing = await this.storage.get(key);
    const record = existing
      ? { ...existing, name, lastSeen: now }
      : { name, balance: DEFAULT_BALANCE, stats: { totalGames: 0, wins: 0, losses: 0, draws: 0, blackjacks: 0, biggestWin: 0 }, createdAt: now, lastSeen: now };
    await this.storage.put(key, record);
    return { id, name, balance: record.balance, stats: toClientStats(record.stats) };
  }

  /** 結算後寫入餘額與戰績。 */
  async saveRound(id, balance, result) {
    const key = this.key(id);
    const existing = (await this.storage.get(key)) || {};
    await this.storage.put(key, {
      ...existing,
      balance,
      stats: result ? addRoundToStats(existing.stats, result) : existing.stats,
      lastSeen: new Date().toISOString(),
    });
  }

  /** 把餘額補回起始籌碼並記一次重領，回傳新餘額。 */
  async rebuy(id) {
    const key = this.key(id);
    const existing = (await this.storage.get(key)) || {};
    const stats = { ...(existing.stats || {}), rebuys: (existing.stats?.rebuys || 0) + 1 };
    await this.storage.put(key, { ...existing, balance: DEFAULT_BALANCE, stats, lastSeen: new Date().toISOString() });
    return DEFAULT_BALANCE;
  }
}
