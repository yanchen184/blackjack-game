/**
 * Blackjack Game Types
 * Version: 1.0.0
 */

// Card types
export interface Card {
  suit: 'hearts' | 'diamonds' | 'clubs' | 'spades';
  rank: string;
  symbol: string;
  value: number;
  display: string;
  hidden?: boolean;
}

// Player status
export type PlayerStatus =
  | 'waiting'
  | 'betting'
  | 'playing'
  | 'stand'
  | 'bust'
  | 'blackjack'
  | 'doubled';

// Room phase
export type RoomPhase =
  | 'waiting'
  | 'betting'
  | 'dealing'
  | 'playing'
  | 'dealer'
  | 'result';

// Player in room
export interface Player {
  id: string;
  name: string;
  balance: number;
  bet: number;
  hand: Card[];
  handValue: number;
  status: PlayerStatus;
  isReady: boolean;
  isMe?: boolean;
}

// Dealer
export interface Dealer {
  hand: Card[];
  handValue: number;
  hidden: boolean;
}

// Room settings
export interface RoomSettings {
  minBet: number;
  maxBet: number;
  maxPlayers: number;
  numDecks: number;
}

// Room state for client
export interface RoomState {
  id: string;
  hostId: string;
  settings: RoomSettings;
  phase: RoomPhase;
  currentPlayerIndex: number;
  currentPlayerId: string | null;
  roundNumber: number;
  players: Player[];
  dealer: Dealer;
}

// Room list item
export interface RoomListItem {
  id: string;
  playerCount: number;
  maxPlayers: number;
  minBet: number;
  maxBet: number;
  phase: RoomPhase;
  hostName: string;
}

// Player data (from login)
export interface PlayerData {
  id: string;
  name: string;
  balance: number;
  stats: {
    totalGames: number;
    wins: number;
    losses: number;
    pushes: number;
    blackjacks: number;
    biggestWin: number;
    rebuys: number;
  };
  createdAt: string;
  lastSeen: string;
}

// Game result
export interface GameResult {
  playerId: string;
  playerName: string;
  bet: number;
  handValue: number;
  payout: number;
  outcome: 'win' | 'lose' | 'push' | 'blackjack' | 'bust';
}

// WebSocket message types
export type WSMessageType =
  // Connection
  | 'CONNECTED'
  | 'LOGIN'
  | 'LOGGED_IN'
  // Room management
  | 'CREATE_ROOM'
  | 'ROOM_CREATED'
  | 'JOIN_ROOM'
  | 'ROOM_JOINED'
  | 'LEAVE_ROOM'
  | 'LEFT_ROOM'
  | 'GET_ROOMS'
  | 'ROOM_LIST'
  // Player events
  | 'PLAYER_JOINED'
  | 'PLAYER_LEFT'
  // Game flow
  | 'START_BETTING'
  | 'BETTING_STARTED'
  | 'PLACE_BET'
  | 'BET_PLACED'
  | 'CARDS_DEALT'
  | 'YOUR_TURN'
  // Player actions
  | 'HIT'
  | 'PLAYER_HIT'
  | 'STAND'
  | 'PLAYER_STAND'
  | 'DOUBLE'
  | 'PLAYER_DOUBLE'
  // Dealer & results
  | 'DEALER_TURN'
  | 'GAME_RESULT'
  | 'ROUND_RESET'
  // Chips
  | 'REBUY'
  | 'BALANCE_UPDATED'
  // Misc
  | 'ERROR'
  | 'PING'
  | 'PONG';

// WebSocket message
export interface WSMessage {
  type: WSMessageType;
  data?: unknown;
  room?: RoomState;
  rooms?: RoomListItem[];
  player?: Player;
  playerId?: string;
  card?: Card;
  drawnCards?: Card[];
  results?: GameResult[];
  amount?: number;
  /** LEFT_ROOM／BALANCE_UPDATED 帶的最新餘額。 */
  balance?: number;
  /** ERROR 的分類，例如 LOBBY_TICKET_INVALID。 */
  code?: string;
  message?: string;
}

// App state
export type AppPage = 'login' | 'lobby' | 'game';
