/**
 * 21 點機器人自我對局：直接呼叫 worker/game/room.js 的引擎，用種子固定的洗牌跑牌局並算出 L4 代理指標。
 * 用法：node scripts/simulate.mjs [rounds] [seed]
 */

import { pathToFileURL } from 'node:url';
import * as engine from '../worker/game/room.js';
import * as deck from '../worker/game/deck.js';

const BET = 10;
const BANKROLL = 1_000_000_000;

/** 種子固定的亂數（mulberry32）。 */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 回傳給 dealInitialCards 的洗牌函式（Fisher-Yates）。 */
export function seededShuffle(random) {
  return (cards) => {
    const shuffled = [...cards];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  };
}

/** A 算 11 還沒被降成 1 時為軟牌。 */
function isSoft(hand) {
  const raw = hand.reduce((sum, card) => sum + card.value, 0);
  const aces = hand.filter((card) => card.rank === 'A').length;
  const value = deck.calculateHandValue(hand);
  return aces > 0 && raw - value < aces * 10;
}

/**
 * 對子要不要分（2 副牌、莊家軟 17 停、可分後加倍、只分一次）。
 */
function shouldSplit(pairValue, up) {
  const between = (lo, hi) => up >= lo && up <= hi;
  switch (pairValue) {
    case 11:
    case 8: return true;
    case 9: return between(2, 6) || between(8, 9);
    case 7: return between(2, 7);
    case 6: return between(2, 6);
    case 4: return between(5, 6);
    case 3:
    case 2: return between(2, 7);
    default: return false;
  }
}

/**
 * 基本策略（2 副牌、莊家軟 17 停、可分牌一次、無投降）。
 * 回傳 'hit' | 'stand' | 'double' | 'split'；不能加倍時退回補牌，軟 18 退回停牌。
 */
export function basicStrategy(hand, upValue, canDouble, canSplit = false) {
  const total = deck.calculateHandValue(hand);
  const up = upValue;
  const between = (lo, hi) => up >= lo && up <= hi;
  const double = (fallback) => (canDouble ? 'double' : fallback);

  if (canSplit && shouldSplit(hand[0].value, up)) return 'split';

  if (isSoft(hand)) {
    if (total >= 19) return 'stand';
    if (total === 18) {
      if (between(3, 6)) return double('stand');
      return up <= 8 ? 'stand' : 'hit';
    }
    if (total === 17) return between(3, 6) ? double('hit') : 'hit';
    if (total >= 15) return between(4, 6) ? double('hit') : 'hit';
    if (total >= 13) return between(5, 6) ? double('hit') : 'hit';
    return 'hit';
  }

  if (total >= 17) return 'stand';
  if (total >= 13) return up <= 6 ? 'stand' : 'hit';
  if (total === 12) return between(4, 6) ? 'stand' : 'hit';
  if (total === 11) return double('hit');
  if (total === 10) return up <= 9 ? double('hit') : 'hit';
  if (total === 9) return between(3, 6) ? double('hit') : 'hit';
  return 'hit';
}

/** 弱策略：學莊家，到 17 才停，從不加倍。 */
export function dealerMimic(hand) {
  return deck.calculateHandValue(hand) >= 17 ? 'stand' : 'hit';
}

export const STRATEGIES = { basic: basicStrategy, mimic: dealerMimic };

/**
 * 跑一局。players 是 [{ id, strategy }]。
 * 回傳每位玩家的結果與這局的觀察值，供指標與不變量檢查使用。
 */
export function playRound(room, shuffle, strategies, bets) {
  const before = new Map(room.players.map((p) => [p.id, p.balance]));
  engine.startBetting(room);
  for (const player of room.players) {
    engine.placeBet(room, player.id, bets?.[player.id] ?? BET);
  }
  engine.dealInitialCards(room, shuffle);

  const totalCards = room.settings.numDecks * 52;
  const decisions = [];
  const leaks = [];
  const initialBets = new Map(room.players.map((p) => [p.id, p.bet]));
  const peeked = room.phase === engine.PHASE.DEALER;

  while (room.phase === engine.PHASE.PLAYING) {
    const view = engine.getRoomStateForClient(room);
    if (view.dealer.hand[1] && !view.dealer.hand[1].hidden) leaks.push(room.roundNumber);
    const player = room.players[room.currentPlayerIndex];
    const hand = player.activeHand === 1 ? player.splitHand : player;
    const totalBet = player.bet + (player.splitHand?.bet ?? 0);
    const canDouble = hand.hand.length === 2 && totalBet + hand.bet <= player.balance;
    const canSplit = !player.splitHand && player.hand.length === 2
      && player.hand[0].value === player.hand[1].value && player.bet * 2 <= player.balance;
    const choice = strategies[player.id](hand.hand, room.dealer.hand[0].value, canDouble, canSplit);
    decisions.push({ playerId: player.id, choice });
    if (choice === 'split') engine.playerSplit(room, player.id);
    else if (choice === 'double') engine.playerDouble(room, player.id);
    else if (choice === 'hit') engine.playerHit(room, player.id);
    else engine.playerStand(room, player.id);
  }

  const handsOf = (p) => (p.splitHand ? [p, p.splitHand] : [p]);
  const contested = room.players.some((p) => p.hand.length > 0 && handsOf(p).some((h) =>
    h.status === engine.PLAYER_STATUS.STAND || h.status === engine.PLAYER_STATUS.DOUBLED));
  const splitPlayers = new Set(room.players.filter((p) => p.splitHand).map((p) => p.id));
  engine.dealerPlay(room);
  const cardsInPlay = room.deck.length + room.dealer.hand.length
    + room.players.reduce((sum, p) => sum + handsOf(p).reduce((n, h) => n + h.hand.length, 0), 0);
  const results = engine.calculateResults(room);
  const dealer = { value: room.dealer.handValue, cards: room.dealer.hand.length };

  return {
    results: results.map((r) => ({
      ...r,
      natural: room.players.find((p) => p.id === r.playerId).status === engine.PLAYER_STATUS.BLACKJACK,
      initialBet: initialBets.get(r.playerId),
      split: splitPlayers.has(r.playerId),
      balanceDelta: room.players.find((p) => p.id === r.playerId).balance - before.get(r.playerId),
    })),
    decisions,
    contested,
    peeked,
    dealer,
    cardsConserved: cardsInPlay === totalCards,
    leaks,
  };
}

function newTable(players, numDecks = 2) {
  const room = engine.createRoom(players[0].id, { minBet: 1, maxBet: 10000, maxPlayers: 5, numDecks });
  for (const { id } of players) engine.addPlayer(room, { id, name: id, balance: BANKROLL });
  return room;
}

/** 5 位基本策略玩家坐滿一桌，算單手指標與各座位期望值。 */
export function simulateTable(rounds, seed) {
  const random = seededRandom(seed);
  const shuffle = seededShuffle(random);
  const seats = [1, 2, 3, 4, 5].map((n) => ({ id: `seat-${n}` }));
  const strategies = Object.fromEntries(seats.map(({ id }) => [id, basicStrategy]));
  const room = newTable(seats);

  const perSeat = Object.fromEntries(seats.map(({ id }) => [id, { payout: 0, bet: 0 }]));
  const counts = { hands: 0, blackjack: 0, push: 0, contested: 0, dealerBust: 0 };
  const choices = { hit: 0, stand: 0, double: 0, split: 0 };
  let handsWithDouble = 0;

  for (let i = 0; i < rounds; i++) {
    const round = playRound(room, shuffle, strategies);
    for (const r of round.results) {
      perSeat[r.playerId].payout += r.payout;
      perSeat[r.playerId].bet += r.initialBet;
      counts.hands++;
      if (r.natural) counts.blackjack++;
      if (r.outcome === 'push') counts.push++;
    }
    if (round.contested) {
      counts.contested++;
      if (round.dealer.value > 21) counts.dealerBust++;
    }
    for (const d of round.decisions) choices[d.choice]++;
    handsWithDouble += round.decisions.filter((d) => d.choice === 'double').length;
    engine.resetForNextRound(room);
  }

  const totalPayout = Object.values(perSeat).reduce((s, v) => s + v.payout, 0);
  const totalBet = Object.values(perSeat).reduce((s, v) => s + v.bet, 0);
  const seatEv = Object.fromEntries(Object.entries(perSeat).map(([id, v]) => [id, v.payout / v.bet]));
  const seatValues = Object.values(seatEv);
  const decisionsTotal = choices.hit + choices.stand + choices.double + choices.split;

  return {
    rounds,
    hands: counts.hands,
    ev: totalPayout / totalBet,
    seatEv,
    seatSpread: Math.max(...seatValues) - Math.min(...seatValues),
    blackjackRate: counts.blackjack / counts.hands,
    pushRate: counts.push / counts.hands,
    dealerBustRate: counts.dealerBust / counts.contested,
    doubleRate: handsWithDouble / counts.hands,
    splitRate: choices.split / counts.hands,
    decisionShare: {
      hit: choices.hit / decisionsTotal,
      stand: choices.stand / decisionsTotal,
      double: choices.double / decisionsTotal,
      split: choices.split / decisionsTotal,
    },
  };
}

/**
 * 基本策略 vs 學莊家：同桌對戰 matchRounds 局為一場，跑 matches 場，回傳基本策略淨贏較多的比例。
 * 每場交換座位，抵銷座位順序。
 */
export function simulateDuel(matches, matchRounds, seed) {
  const random = seededRandom(seed);
  const shuffle = seededShuffle(random);
  let strongAhead = 0;
  let ties = 0;
  const net = { strong: 0, weak: 0 };

  for (let m = 0; m < matches; m++) {
    const order = m % 2 === 0 ? ['strong', 'weak'] : ['weak', 'strong'];
    const room = newTable(order.map((id) => ({ id })));
    const strategies = { strong: basicStrategy, weak: dealerMimic };
    for (let i = 0; i < matchRounds; i++) {
      playRound(room, shuffle, strategies);
      engine.resetForNextRound(room);
    }
    const balance = Object.fromEntries(room.players.map((p) => [p.id, p.balance]));
    net.strong += balance.strong - BANKROLL;
    net.weak += balance.weak - BANKROLL;
    if (balance.strong > balance.weak) strongAhead++;
    else if (balance.strong === balance.weak) ties++;
  }

  const wagered = matches * matchRounds * BET;
  return {
    matches,
    matchRounds,
    strongAheadRate: strongAhead / matches,
    tieRate: ties / matches,
    strongEv: net.strong / wagered,
    weakEv: net.weak / wagered,
  };
}

/** 隨機下注、隨機決策的牌局，給不變量測試用。 */
export function* randomRounds(rounds, seed) {
  const random = seededRandom(seed);
  const shuffle = seededShuffle(random);
  const ids = ['p1', 'p2', 'p3'];
  const pick = (hand, up, canDouble, canSplit) => {
    const options = ['hit', 'stand', ...(canDouble ? ['double'] : []), ...(canSplit ? ['split'] : [])];
    return options[Math.floor(random() * options.length)];
  };
  const strategies = Object.fromEntries(ids.map((id) => [id, pick]));
  const room = engine.createRoom('p1', { minBet: 1, maxBet: 500, maxPlayers: 5, numDecks: 1 + Math.floor(random() * 8) });
  for (const id of ids) engine.addPlayer(room, { id, name: id, balance: 1_000_000 });

  for (let i = 0; i < rounds; i++) {
    const bets = Object.fromEntries(ids.map((id) => [id, 1 + Math.floor(random() * 500)]));
    yield playRound(room, shuffle, strategies, bets);
    engine.resetForNextRound(room);
  }
}

const pct = (value) => `${(value * 100).toFixed(2)}%`;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rounds = Number(process.argv[2] ?? 200_000);
  const seed = Number(process.argv[3] ?? 21);
  const table = simulateTable(rounds, seed);
  const duel = simulateDuel(1000, 500, seed + 1);
  console.log(`牌局 ${table.rounds}，手牌 ${table.hands}，種子 ${seed}`);
  console.log(`基本策略每注期望值   ${pct(table.ev)}`);
  console.log(`各座位期望值         ${Object.values(table.seatEv).map(pct).join(' / ')}（差 ${pct(table.seatSpread)}）`);
  console.log(`玩家 blackjack 率    ${pct(table.blackjackRate)}`);
  console.log(`平手率               ${pct(table.pushRate)}`);
  console.log(`莊家爆牌率           ${pct(table.dealerBustRate)}`);
  console.log(`加倍比例             ${pct(table.doubleRate)}`);
  console.log(`分牌比例             ${pct(table.splitRate)}`);
  console.log(`決策佔比             補牌 ${pct(table.decisionShare.hit)} / 停牌 ${pct(table.decisionShare.stand)} / 加倍 ${pct(table.decisionShare.double)} / 分牌 ${pct(table.decisionShare.split)}`);
  console.log(`強 vs 弱 500 局領先  ${pct(duel.strongAheadRate)}（${duel.matches} 場，平手 ${pct(duel.tieRate)}）`);
  console.log(`強／弱每注期望值     ${pct(duel.strongEv)} / ${pct(duel.weakEv)}（差 ${pct(duel.strongEv - duel.weakEv)}）`);
}
