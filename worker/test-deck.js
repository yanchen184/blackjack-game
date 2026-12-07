/**
 * 測試用固定牌序：ranks 依發牌順序排列（玩家兩張、莊家兩張、之後補牌），其餘牌照原順序放在底下。
 * drawCard 從陣列尾端抽牌，所以指定的牌反向放在最後。
 * @param {string[]} ranks
 */
export function fixedShuffle(ranks) {
  return (cards) => {
    const rest = [...cards];
    const top = ranks.map((rank) => rest.splice(rest.findIndex((card) => card.rank === rank), 1)[0]);
    return [...rest, ...top.reverse()];
  };
}
