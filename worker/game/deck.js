/**
 * Blackjack Deck Module
 * Handles deck creation, shuffling, and card operations
 */

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'];
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

const SUIT_SYMBOLS = {
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
  spades: '♠'
};

/**
 * Get the base value of a card (A=11, J/Q/K=10)
 */
function getCardValue(rank) {
  if (rank === 'A') return 11;
  if (['J', 'Q', 'K'].includes(rank)) return 10;
  return parseInt(rank);
}

/**
 * Create a single card object
 */
function createCard(suit, rank) {
  return {
    suit,
    rank,
    symbol: SUIT_SYMBOLS[suit],
    value: getCardValue(rank),
    display: `${rank}${SUIT_SYMBOLS[suit]}`
  };
}

/**
 * Create a standard 52-card deck
 */
function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(createCard(suit, rank));
    }
  }
  return deck;
}

/**
 * Create multiple decks (casino usually uses 6-8 decks)
 */
function createMultiDeck(numDecks = 1) {
  const deck = [];
  for (let i = 0; i < numDecks; i++) {
    deck.push(...createDeck());
  }
  return deck;
}

/** Uniform integer in [0, max) from the platform CSPRNG, without modulo bias. */
function randomIndex(max) {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf); while (buf[0] >= limit);
  return buf[0] % max;
}

/**
 * Fisher-Yates shuffle algorithm
 */
function shuffleDeck(deck) {
  const shuffled = [...deck];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

/**
 * Draw a card from the deck
 */
function drawCard(deck) {
  if (deck.length === 0) {
    throw new Error('Deck is empty');
  }
  return deck.pop();
}

/**
 * Calculate hand value with Ace optimization
 * Returns the best value (closest to 21 without busting)
 */
function calculateHandValue(hand) {
  let value = 0;
  let aces = 0;

  for (const card of hand) {
    value += card.value;
    if (card.rank === 'A') {
      aces++;
    }
  }

  // Convert Aces from 11 to 1 if busting
  while (value > 21 && aces > 0) {
    value -= 10;
    aces--;
  }

  return value;
}

/**
 * Check if hand is a blackjack (A + 10-value card)
 */
function isBlackjack(hand) {
  return hand.length === 2 && calculateHandValue(hand) === 21;
}

/**
 * Check if hand is busted (over 21)
 */
function isBusted(hand) {
  return calculateHandValue(hand) > 21;
}

/**
 * Get hand status string
 */
function getHandStatus(hand) {
  const value = calculateHandValue(hand);
  if (isBlackjack(hand)) return 'blackjack';
  if (value > 21) return 'bust';
  if (value === 21) return '21';
  return value.toString();
}

export {
  SUITS,
  RANKS,
  SUIT_SYMBOLS,
  createDeck,
  createMultiDeck,
  shuffleDeck,
  drawCard,
  calculateHandValue,
  isBlackjack,
  isBusted,
  getHandStatus,
  getCardValue
};
