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
    isReady: false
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

/**
 * A player leaving mid-round loses the bet. Returns the result to record, or null.
 */
function forfeitBet(room, playerId) {
  const player = room.players.find(p => p.id === playerId);
  const roundLive = room.phase === PHASE.PLAYING || room.phase === PHASE.DEALER
    || (room.phase === PHASE.RESULT && room.settling);
  if (!player || !roundLive || !inHand(player)) return null;
  const result = {
    playerId: player.id,
    playerName: player.name,
    bet: player.bet,
    handValue: player.handValue,
    payout: -player.bet,
    outcome: 'lose'
  };
  player.balance -= player.bet;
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
 * Player hits (takes a card)
 */
function playerHit(room, playerId) {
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

  if (player.status !== PLAYER_STATUS.PLAYING) {
    throw new Error('Cannot hit');
  }

  // Draw a card
  const card = deck.drawCard(room.deck);
  player.hand.push(card);
  player.handValue = deck.calculateHandValue(player.hand);

  if (deck.isBusted(player.hand)) {
    player.status = PLAYER_STATUS.BUST;
    moveToNextPlayer(room);
  } else if (player.handValue === 21) {
    player.status = PLAYER_STATUS.STAND;
    moveToNextPlayer(room);
  }

  return { room, card };
}

/**
 * Player stands (stops taking cards)
 */
function playerStand(room, playerId) {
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

  player.status = PLAYER_STATUS.STAND;
  moveToNextPlayer(room);

  return room;
}

/**
 * Player doubles (double bet, take one card, then stand)
 */
function playerDouble(room, playerId) {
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

  if (player.hand.length !== 2) {
    throw new Error('Can only double on first two cards');
  }

  if (player.bet * 2 > player.balance) {
    throw new Error('Insufficient balance to double');
  }

  // Double the bet
  player.bet *= 2;

  // Draw one card
  const card = deck.drawCard(room.deck);
  player.hand.push(card);
  player.handValue = deck.calculateHandValue(player.hand);

  // Set status
  if (deck.isBusted(player.hand)) {
    player.status = PLAYER_STATUS.BUST;
  } else {
    player.status = PLAYER_STATUS.DOUBLED;
  }

  moveToNextPlayer(room);

  return { room, card };
}

/**
 * Move to next player or dealer phase
 */
function moveToNextPlayer(room) {
  room.currentPlayerIndex++;

  // Skip players who can't play
  while (room.currentPlayerIndex < room.players.length) {
    const player = room.players[room.currentPlayerIndex];
    if (player.status === PLAYER_STATUS.PLAYING) {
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
  const contested = room.players.some(p => inHand(p)
    && (p.status === PLAYER_STATUS.STAND || p.status === PLAYER_STATUS.DOUBLED));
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
 * Calculate results and update balances
 */
function calculateResults(room) {
  if (room.phase !== PHASE.RESULT) {
    throw new Error('Not in result phase');
  }

  const dealerValue = room.dealer.handValue;
  const dealerBusted = dealerValue > 21;
  const dealerBlackjack = deck.isBlackjack(room.dealer.hand);

  const results = [];

  for (const player of room.players) {
    if (!inHand(player)) continue;
    let result = {
      playerId: player.id,
      playerName: player.name,
      bet: player.bet,
      handValue: player.handValue,
      payout: 0,
      outcome: ''
    };

    // Player busted - loses bet
    if (player.status === PLAYER_STATUS.BUST) {
      result.payout = -player.bet;
      result.outcome = 'bust';
      player.balance -= player.bet;
    }
    // Player has blackjack
    else if (player.status === PLAYER_STATUS.BLACKJACK) {
      if (dealerBlackjack) {
        // Push - return bet
        result.payout = 0;
        result.outcome = 'push';
      } else {
        // Blackjack pays 3:2
        result.payout = Math.floor(player.bet * 1.5);
        result.outcome = 'blackjack';
        player.balance += result.payout;
      }
    }
    // Dealer blackjack beats every other hand
    else if (dealerBlackjack) {
      result.payout = -player.bet;
      result.outcome = 'lose';
      player.balance -= player.bet;
    }
    // Dealer busted - player wins
    else if (dealerBusted) {
      result.payout = player.bet;
      result.outcome = 'win';
      player.balance += player.bet;
    }
    // Compare values
    else if (player.handValue > dealerValue) {
      result.payout = player.bet;
      result.outcome = 'win';
      player.balance += player.bet;
    } else if (player.handValue < dealerValue) {
      result.payout = -player.bet;
      result.outcome = 'lose';
      player.balance -= player.bet;
    } else {
      // Push
      result.payout = 0;
      result.outcome = 'push';
    }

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
  dealerPlay,
  calculateResults,
  resetForNextRound,
  getRoomStateForClient
};
