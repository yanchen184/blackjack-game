/**
 * Blackjack Room Management
 * Handles room creation, player management, and game state
 */

import * as deck from './deck.js';

// Room phases
const PHASE = {
  WAITING: 'waiting',     // Waiting for players
  BETTING: 'betting',     // Players placing bets
  DEALING: 'dealing',     // Dealing initial cards
  PLAYING: 'playing',     // Players taking turns
  DEALER: 'dealer',       // Dealer's turn
  RESULT: 'result'        // Showing results
};

// Player status
const PLAYER_STATUS = {
  WAITING: 'waiting',
  BETTING: 'betting',
  PLAYING: 'playing',
  STAND: 'stand',
  BUST: 'bust',
  BLACKJACK: 'blackjack',
  DOUBLED: 'doubled'
};

/**
 * Generate a random room ID
 */
function generateRoomId() {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

const DEFAULT_SETTINGS = { minBet: 10, maxBet: 500, maxPlayers: 5, numDecks: 2 };
const MAX_BET_LIMIT = 10000;
const MAX_PLAYERS_LIMIT = 5;
const MAX_DECKS_LIMIT = 8;

const isIntIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/**
 * Validate room settings; missing fields use the defaults.
 */
function validateSettings(settings = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...(settings && typeof settings === 'object' ? settings : {}) };
  const valid = isIntIn(merged.minBet, 1, MAX_BET_LIMIT)
    && isIntIn(merged.maxBet, merged.minBet, MAX_BET_LIMIT)
    && isIntIn(merged.maxPlayers, 1, MAX_PLAYERS_LIMIT)
    && isIntIn(merged.numDecks, 1, MAX_DECKS_LIMIT);
  if (!valid) throw new Error('Invalid room settings');
  return {
    minBet: merged.minBet,
    maxBet: merged.maxBet,
    maxPlayers: merged.maxPlayers,
    numDecks: merged.numDecks
  };
}

/**
 * Create a new room
 */
function createRoom(hostId, settings = {}) {
  const roomId = generateRoomId();

  return {
    id: roomId,
    hostId: hostId,
    settings: validateSettings(settings),
    players: [],
    dealer: {
      hand: [],
      handValue: 0,
      hidden: true
    },
    deck: [],
    phase: PHASE.WAITING,
    currentPlayerIndex: -1,
    roundNumber: 0,
    settling: false,        // From the dealer's turn until results are sent
    createdAt: Date.now()
  };
}

/**
 * Add player to room
 */
function addPlayer(room, player) {
  if (room.players.length >= room.settings.maxPlayers) {
    throw new Error('Room is full');
  }

  if (room.phase !== PHASE.WAITING && room.phase !== PHASE.RESULT) {
    throw new Error('Game in progress, wait for next round');
  }

  const existingPlayer = room.players.find(p => p.id === player.id);
  if (existingPlayer) {
    throw new Error('Already in room');
  }

  room.players.push({
    id: player.id,
    name: player.name,
    balance: player.balance,
    bet: 0,
    hand: [],
    handValue: 0,
    status: PLAYER_STATUS.WAITING,
    isReady: false,
    splitHand: null,
    activeHand: 0
  });

  return room;
}

/**
 * Remove player from room
 */
function removePlayer(room, playerId) {
  const index = room.players.findIndex(p => p.id === playerId);
  if (index === -1) return room;

  room.players.splice(index, 1);

  // If host left, assign new host
  if (room.hostId === playerId && room.players.length > 0) {
    room.hostId = room.players[0].id;
  }

  if (room.phase === PHASE.PLAYING) {
    // Keep the turn on the same player; if the leaver had the turn, pass it on
    if (index < room.currentPlayerIndex) {
      room.currentPlayerIndex--;
    } else if (index === room.currentPlayerIndex) {
      room.currentPlayerIndex--;
      moveToNextPlayer(room);
    }
  } else if (room.currentPlayerIndex >= room.players.length) {
    room.currentPlayerIndex = room.players.length - 1;
  }

  return room;
}

/**
 * Start betting phase
 */
function startBetting(room) {
  if (room.players.length < 1) {
    throw new Error('Need at least 1 player');
  }

  const roundOver = room.phase === PHASE.WAITING || room.phase === PHASE.RESULT;
  if (room.settling || !roundOver) {
    throw new Error('Round in progress');
  }

  if (!room.players.some(p => p.balance >= room.settings.minBet)) {
    throw new Error('No player can cover the minimum bet');
  }

  room.phase = PHASE.BETTING;
  room.roundNumber++;

  // Reset all players for new round; players who cannot cover the minimum bet sit out
  for (const player of room.players) {
    player.bet = 0;
    player.hand = [];
    player.handValue = 0;
    player.status = player.balance >= room.settings.minBet ? PLAYER_STATUS.BETTING : PLAYER_STATUS.WAITING;
    player.isReady = false;
    player.splitHand = null;
    player.activeHand = 0;
  }

  // Reset dealer
  room.dealer = {
    hand: [],
    handValue: 0,
    hidden: true
  };

  return room;
}

/**
 * Place a bet
 */
function placeBet(room, playerId, amount) {
  if (room.phase !== PHASE.BETTING) {
    throw new Error('Not in betting phase');
  }

  const player = room.players.find(p => p.id === playerId);
  if (!player) {
    throw new Error('Player not in room');
  }

  if (player.status !== PLAYER_STATUS.BETTING) {
    throw new Error('Insufficient balance');
  }

  if (!Number.isInteger(amount)) {
    throw new Error('Bet must be a whole number');
  }

  if (amount < room.settings.minBet || amount > room.settings.maxBet) {
    throw new Error(`Bet must be between ${room.settings.minBet} and ${room.settings.maxBet}`);
  }

  if (amount > player.balance) {
    throw new Error('Insufficient balance');
  }

  player.bet = amount;
  player.isReady = true;

  return room;
}

/**
 * Check if all players have bet
 */
function allPlayersBet(room) {
  const bettors = room.players.filter(p => p.status === PLAYER_STATUS.BETTING);
  return bettors.length > 0 && bettors.every(p => p.isReady && p.bet > 0);
}

/**
 * A player who sat out gets a betting seat back after a rebuy.
 */
function rejoinBetting(room, playerId) {
  const player = room.players.find(p => p.id === playerId);
  if (player && room.phase === PHASE.BETTING && player.status === PLAYER_STATUS.WAITING
      && player.balance >= room.settings.minBet) {
    player.status = PLAYER_STATUS.BETTING;
  }
  return room;
}

const inHand = (player) => player.bet > 0 && player.hand.length > 0;

/** 玩家的手牌：第一手存在玩家本身，分牌後的第二手存在 splitHand。 */
const handsOf = (player) => (player.splitHand ? [player, player.splitHand] : [player]);

/** 這一局押在桌上的總注額。 */
const totalBet = (player) => handsOf(player).reduce((sum, h) => sum + h.bet, 0);

const canAct = (player) => handsOf(player).some(h => h.status === PLAYER_STATUS.PLAYING);

/** 目前輪到的那一手。 */
const activeHandOf = (player) => (player.activeHand === 1 && player.splitHand ? player.splitHand : player);

const isPair = (hand) => hand.length === 2 && hand[0].value === hand[1].value;

function drawInto(room, hand) {
  const card = deck.drawCard(room.deck);
  hand.hand.push(card);
  hand.handValue = deck.calculateHandValue(hand.hand);
  return card;
}

/** 這一手結束後：分牌的第二手還沒打就換它，否則換下一位玩家。 */
function finishHand(room, player) {
  if (player.activeHand === 0 && player.splitHand?.status === PLAYER_STATUS.PLAYING) {
    player.activeHand = 1;
    return;
  }
  moveToNextPlayer(room);
}

/** 輪到行動的玩家才能出手；回傳玩家與目前那一手。 */
function actingHand(room, playerId) {
  if (room.phase !== PHASE.PLAYING) {
    throw new Error('Not in playing phase');
  }
  const player = room.players.find(p => p.id === playerId);
  if (!player) {
    throw new Error('Player not in room');
  }
  if (room.players[room.currentPlayerIndex].id !== playerId) {
    throw new Error('Not your turn');
  }
  return { player, hand: activeHandOf(player) };
}

/**
 * A player leaving mid-round loses the bet. Returns the result to record, or null.
 */
function forfeitBet(room, playerId) {
  const player = room.players.find(p => p.id === playerId);
  const roundLive = room.phase === PHASE.PLAYING || room.phase === PHASE.DEALER
    || (room.phase === PHASE.RESULT && room.settling);
  if (!player || !roundLive || !inHand(player)) return null;
  const stake = totalBet(player);
  const result = {
    playerId: player.id,
    playerName: player.name,
    bet: stake,
    handValue: player.handValue,
    payout: -stake,
    outcome: 'lose'
  };
  player.balance -= stake;
  return { result, balance: player.balance };
}

/**
 * Deal initial cards
 */
function dealInitialCards(room, shuffle = deck.shuffleDeck) {
  if (room.phase !== PHASE.BETTING) {
    throw new Error('Not in betting phase');
  }

  // Create and shuffle deck
  room.deck = shuffle(deck.createMultiDeck(room.settings.numDecks));
  room.phase = PHASE.DEALING;

  // Deal 2 cards to each player who bet
  for (const player of room.players) {
    if (player.bet <= 0) continue;
    player.hand = [deck.drawCard(room.deck), deck.drawCard(room.deck)];
    player.handValue = deck.calculateHandValue(player.hand);

    if (deck.isBlackjack(player.hand)) {
      player.status = PLAYER_STATUS.BLACKJACK;
    } else {
      player.status = PLAYER_STATUS.PLAYING;
    }
  }

  // Deal 2 cards to dealer (second card hidden)
  room.dealer.hand = [deck.drawCard(room.deck), deck.drawCard(room.deck)];
  room.dealer.handValue = deck.calculateHandValue(room.dealer.hand);
  room.dealer.hidden = true;

  // Dealer peeks when showing an ace or a ten-value card; a blackjack ends the round at once
  const upcard = room.dealer.hand[0];
  if ((upcard.rank === 'A' || upcard.value === 10) && deck.isBlackjack(room.dealer.hand)) {
    room.phase = PHASE.DEALER;
    room.currentPlayerIndex = room.players.length;
    return room;
  }

  // Start playing phase with the first player who can act
  room.phase = PHASE.PLAYING;
  room.currentPlayerIndex = -1;
  moveToNextPlayer(room);

  return room;
}

/**
 * Player hits (takes a card) on the active hand
 */
function playerHit(room, playerId) {
  const { player, hand } = actingHand(room, playerId);

  if (hand.status !== PLAYER_STATUS.PLAYING) {
    throw new Error('Cannot hit');
  }

  const card = drawInto(room, hand);

  if (hand.handValue > 21) {
    hand.status = PLAYER_STATUS.BUST;
    finishHand(room, player);
  } else if (hand.handValue === 21) {
    hand.status = PLAYER_STATUS.STAND;
    finishHand(room, player);
  }

  return { room, card };
}

/**
 * Player stands on the active hand
 */
function playerStand(room, playerId) {
  const { player, hand } = actingHand(room, playerId);

  hand.status = PLAYER_STATUS.STAND;
  finishHand(room, player);

  return room;
}

/**
 * Player doubles the active hand (double its bet, take one card, then stand)
 */
function playerDouble(room, playerId) {
  const { player, hand } = actingHand(room, playerId);

  if (hand.hand.length !== 2) {
    throw new Error('Can only double on first two cards');
  }

  if (totalBet(player) + hand.bet > player.balance) {
    throw new Error('Insufficient balance to double');
  }

  hand.bet *= 2;
  const card = drawInto(room, hand);
  hand.status = hand.handValue > 21 ? PLAYER_STATUS.BUST : PLAYER_STATUS.DOUBLED;
  finishHand(room, player);

  return { room, card };
}

/**
 * Player splits a pair of equal-value cards into two hands, once per round.
 * Each hand gets one more card; split aces get one card each and stand.
 * A two-card 21 after a split counts as 21, not blackjack.
 */
function playerSplit(room, playerId) {
  const { player } = actingHand(room, playerId);

  if (player.splitHand) {
    throw new Error('Already split');
  }

  if (player.status !== PLAYER_STATUS.PLAYING || !isPair(player.hand)) {
    throw new Error('Can only split a pair');
  }

  if (player.bet * 2 > player.balance) {
    throw new Error('Insufficient balance to split');
  }

  const [first, second] = player.hand;
  player.hand = [first];
  player.splitHand = { bet: player.bet, hand: [second], handValue: 0, status: PLAYER_STATUS.PLAYING };
  const cards = [drawInto(room, player), drawInto(room, player.splitHand)];

  const aces = first.rank === 'A';
  for (const hand of handsOf(player)) {
    if (aces || hand.handValue === 21) hand.status = PLAYER_STATUS.STAND;
  }

  player.activeHand = 0;
  if (player.status !== PLAYER_STATUS.PLAYING) finishHand(room, player);

  return { room, cards };
}

/**
 * Move to next player or dealer phase
 */
function moveToNextPlayer(room) {
  room.currentPlayerIndex++;

  // Skip players who can't play
  while (room.currentPlayerIndex < room.players.length) {
    const player = room.players[room.currentPlayerIndex];
    if (canAct(player)) {
      player.activeHand = player.status === PLAYER_STATUS.PLAYING ? 0 : 1;
      break;
    }
    room.currentPlayerIndex++;
  }

  // If no more players, move to dealer phase
  if (room.currentPlayerIndex >= room.players.length) {
    room.phase = PHASE.DEALER;
  }
}

/**
 * Dealer plays (hits until 17 or higher)
 */
function dealerPlay(room) {
  if (room.phase !== PHASE.DEALER) {
    throw new Error('Not in dealer phase');
  }

  room.dealer.hidden = false;
  const drawnCards = [];

  // Dealer draws only while a standing hand still needs to be beaten; hits 16 or less, stands on all 17s
  const contested = room.players.some(p => inHand(p) && handsOf(p)
    .some(h => h.status === PLAYER_STATUS.STAND || h.status === PLAYER_STATUS.DOUBLED));
  while (contested && room.dealer.handValue < 17) {
    const card = deck.drawCard(room.deck);
    room.dealer.hand.push(card);
    room.dealer.handValue = deck.calculateHandValue(room.dealer.hand);
    drawnCards.push(card);
  }

  room.phase = PHASE.RESULT;

  return { room, drawnCards };
}

/**
 * Settle one hand against the dealer. Returns { payout, outcome }.
 */
function settleHand(hand, dealer) {
  if (hand.status === PLAYER_STATUS.BUST) return { payout: -hand.bet, outcome: 'bust' };
  if (hand.status === PLAYER_STATUS.BLACKJACK) {
    return dealer.blackjack
      ? { payout: 0, outcome: 'push' }
      : { payout: Math.floor(hand.bet * 1.5), outcome: 'blackjack' };
  }
  // Dealer blackjack beats every other hand
  if (dealer.blackjack) return { payout: -hand.bet, outcome: 'lose' };
  if (dealer.value > 21 || hand.handValue > dealer.value) return { payout: hand.bet, outcome: 'win' };
  if (hand.handValue < dealer.value) return { payout: -hand.bet, outcome: 'lose' };
  return { payout: 0, outcome: 'push' };
}

/** 分牌後兩手合併成一筆：兩手都爆牌記爆牌，其餘看淨輸贏。 */
function combinedOutcome(hands) {
  if (hands.every(h => h.outcome === 'bust')) return 'bust';
  const net = hands.reduce((sum, h) => sum + h.payout, 0);
  if (net > 0) return 'win';
  if (net < 0) return 'lose';
  return 'push';
}

/**
 * Calculate results and update balances; one result per player.
 * A split player's result also lists each hand under `hands`.
 */
function calculateResults(room) {
  if (room.phase !== PHASE.RESULT) {
    throw new Error('Not in result phase');
  }

  const dealer = { value: room.dealer.handValue, blackjack: deck.isBlackjack(room.dealer.hand) };
  const results = [];

  for (const player of room.players) {
    if (!inHand(player)) continue;
    const hands = handsOf(player).map(h => ({ bet: h.bet, handValue: h.handValue, ...settleHand(h, dealer) }));
    const payout = hands.reduce((sum, h) => sum + h.payout, 0);
    const result = {
      playerId: player.id,
      playerName: player.name,
      bet: totalBet(player),
      handValue: player.handValue,
      payout,
      outcome: player.splitHand ? combinedOutcome(hands) : hands[0].outcome
    };
    if (player.splitHand) result.hands = hands;
    player.balance += payout;
    results.push(result);
  }

  return results;
}

/**
 * Reset room for next round
 */
function resetForNextRound(room) {
  room.phase = PHASE.WAITING;
  room.currentPlayerIndex = -1;

  for (const player of room.players) {
    player.bet = 0;
    player.hand = [];
    player.handValue = 0;
    player.status = PLAYER_STATUS.WAITING;
    player.isReady = false;
    player.splitHand = null;
    player.activeHand = 0;
  }

  room.dealer = {
    hand: [],
    handValue: 0,
    hidden: true
  };

  room.deck = [];

  return room;
}

/**
 * Get room state for client (hide dealer's hidden card)
 */
function getRoomStateForClient(room, playerId = null) {
  const state = {
    id: room.id,
    hostId: room.hostId,
    settings: room.settings,
    phase: room.phase,
    currentPlayerIndex: room.currentPlayerIndex,
    currentPlayerId: room.currentPlayerIndex >= 0 && room.currentPlayerIndex < room.players.length
      ? room.players[room.currentPlayerIndex].id
      : null,
    roundNumber: room.roundNumber,
    players: room.players.map(p => ({
      id: p.id,
      name: p.name,
      balance: p.balance,
      bet: p.bet,
      hand: p.hand,
      handValue: p.handValue,
      status: p.status,
      isReady: p.isReady,
      splitHand: p.splitHand,
      activeHand: p.activeHand,
      // 斷線保留中的剩餘毫秒，連線中為 null
      reconnectMs: p.disconnectedUntil ? Math.max(0, p.disconnectedUntil - Date.now()) : null,
      isMe: p.id === playerId
    })),
    dealer: {
      hand: room.dealer.hand.length > 0
        ? (room.dealer.hidden
          ? [room.dealer.hand[0], { hidden: true }]  // Hide second card
          : room.dealer.hand)
        : [],  // Empty array if no cards yet
      handValue: room.dealer.hand.length > 0
        ? (room.dealer.hidden
          ? room.dealer.hand[0]?.value || 0
          : room.dealer.handValue)
        : 0,
      hidden: room.dealer.hidden
    }
  };

  return state;
}

export {
  PHASE,
  PLAYER_STATUS,
  generateRoomId,
  validateSettings,
  createRoom,
  addPlayer,
  removePlayer,
  startBetting,
  placeBet,
  allPlayersBet,
  rejoinBetting,
  forfeitBet,
  dealInitialCards,
  playerHit,
  playerStand,
  playerDouble,
  playerSplit,
  dealerPlay,
  calculateResults,
  resetForNextRound,
  getRoomStateForClient
};
