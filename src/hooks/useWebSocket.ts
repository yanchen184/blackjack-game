/**
 * 21 點 WebSocket 連線：登入、房間、牌局動作與餘額同步。
 */

import { useRef, useCallback, useEffect, useState } from 'react';
import type { WSMessage, PlayerData, RoomState, RoomListItem, GameResult, Card } from '../types';
import { errorText } from '../errorText';

const WS_URL = import.meta.env.VITE_WS_URL || location.origin.replace(/^http/, 'ws');

interface UseWebSocketReturn {
  connected: boolean;
  loggedIn: boolean;
  room: RoomState | null;
  rooms: RoomListItem[];
  results: GameResult[] | null;
  /** 伺服器回報的最新餘額；登入後尚未收到時為 null。 */
  balance: number | null;
  lastError: string | null;
  lastCard: Card | null;
  dealerCards: Card[];
  // Actions
  /** credentials 在每次連線（含重連）時呼叫，大廳票證只有 5 分鐘，所以每次都要新的。 */
  login: (player: PlayerData, credentials: Credentials) => void;
  /** 清掉登入身分並換一條未登入的連線。 */
  logout: () => void;
  createRoom: (settings?: Partial<{ minBet: number; maxBet: number; maxPlayers: number }>) => void;
  joinRoom: (roomId: string) => void;
  leaveRoom: () => void;
  getRooms: () => void;
  startBetting: () => void;
  placeBet: (amount: number) => void;
  hit: () => void;
  stand: () => void;
  double: () => void;
  split: () => void;
  /** 餘額不足最低注時把籌碼補回起始值。 */
  rebuy: () => void;
}

export type LoginData = { idToken: string } | { lobbyTicket: string };
export type Credentials = () => Promise<LoginData | null>;

const noCredentials: Credentials = async () => null;

async function sendLogin(ws: WebSocket, credentials: Credentials): Promise<void> {
  const data = await credentials();
  if (data && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'LOGIN', data }));
  }
}

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<PlayerData | null>(null);
  const credentialsRef = useRef<Credentials>(noCredentials);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldReconnectRef = useRef(true);

  const [connected, setConnected] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [rooms, setRooms] = useState<RoomListItem[]>([]);
  const [results, setResults] = useState<GameResult[] | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastCard, setLastCard] = useState<Card | null>(null);
  const [dealerCards, setDealerCards] = useState<Card[]>([]);

  // Connect on mount and reconnect after unexpected closes
  useEffect(() => {
    shouldReconnectRef.current = true;

    const connect = () => {
      // Don't create new connection if one is open or connecting
      if (wsRef.current?.readyState === WebSocket.OPEN ||
          wsRef.current?.readyState === WebSocket.CONNECTING) {
        return;
      }

      console.log('[WS] Creating new connection...');
      const ws = new WebSocket(`${WS_URL}/ws/blackjack`);
      wsRef.current = ws;
      // 已被新連線取代的舊連線，事件不再影響狀態
      const isCurrent = () => wsRef.current === ws;

      ws.onopen = () => {
        if (!isCurrent()) return;
        console.log('[WS] Connected');
        setConnected(true);
        setLastError(null);

        // Re-login if we have player data
        if (playerRef.current) {
          sendLogin(ws, credentialsRef.current).catch(() => setLastError('登入失敗，請重新登入'));
        }
      };

      // 房內狀態帶有每位玩家的餘額，自己那一筆就是最新餘額
      const applyRoom = (next: RoomState | null) => {
        setRoom(next);
        const me = next?.players.find(p => p.id === playerRef.current?.id);
        if (me) setBalance(me.balance);
      };

      ws.onmessage = (event) => {
        if (!isCurrent()) return;
        try {
          const msg: WSMessage = JSON.parse(event.data);
          console.log('[WS] Message:', msg.type, msg);

          switch (msg.type) {
            case 'CONNECTED':
              // Server sends CONNECTED - we already login on open, so ignore
              break;

            case 'LOGGED_IN':
              // room 是 Hub 仍保留的座位；沒有座位時回到大廳
              setLoggedIn(true);
              applyRoom(msg.room ?? null);
              if (!msg.room) {
                setResults(null);
                setLastCard(null);
                setDealerCards([]);
              }
              break;

            case 'ROOM_CREATED':
            case 'ROOM_JOINED':
              if (msg.room) {
                applyRoom(msg.room);
                setResults(null);
              }
              break;

            case 'LEFT_ROOM':
              if (typeof msg.balance === 'number') setBalance(msg.balance);
              setRoom(null);
              setResults(null);
              setLastCard(null);
              setDealerCards([]);
              break;

            case 'ROOM_LIST':
              setRooms(msg.rooms || []);
              break;

            case 'PLAYER_JOINED':
            case 'PLAYER_LEFT':
            case 'BETTING_STARTED':
            case 'BET_PLACED':
            case 'CARDS_DEALT':
            case 'YOUR_TURN':
            case 'PLAYER_STAND':
            case 'ROUND_RESET':
              if (msg.room) {
                applyRoom(msg.room);
                if (msg.type === 'ROUND_RESET' || msg.type === 'BETTING_STARTED') {
                  setResults(null);
                  setLastCard(null);
                  setDealerCards([]);
                }
              }
              break;

            case 'PLAYER_SPLIT':
              if (msg.room) applyRoom(msg.room);
              break;

            case 'PLAYER_HIT':
            case 'PLAYER_DOUBLE':
              if (msg.room) applyRoom(msg.room);
              if (msg.card) setLastCard(msg.card);
              break;

            case 'DEALER_TURN':
              if (msg.room) applyRoom(msg.room);
              if (msg.drawnCards) setDealerCards(msg.drawnCards);
              break;

            case 'GAME_RESULT':
              if (msg.room) applyRoom(msg.room);
              if (msg.results) setResults(msg.results);
              break;

            case 'BALANCE_UPDATED':
              if (msg.room) applyRoom(msg.room);
              if (msg.playerId === playerRef.current?.id && typeof msg.balance === 'number') {
                setBalance(msg.balance);
              }
              break;

            case 'ERROR':
              setLastError(msg.code === 'LOBBY_TICKET_INVALID'
                ? `大廳帳號驗證失敗：${msg.message}，請重新登入`
                : errorText(msg.message));
              setTimeout(() => setLastError(null), 3000);
              break;

            case 'PONG':
              // Heartbeat response
              break;
          }
        } catch (err) {
          console.error('[WS] Parse error:', err);
        }
      };

      ws.onclose = () => {
        if (!isCurrent()) return;
        console.log('[WS] Disconnected');
        setConnected(false);
        setLoggedIn(false);

        // Only reconnect if not intentionally closed
        if (shouldReconnectRef.current) {
          reconnectTimeoutRef.current = setTimeout(() => {
            connect();
          }, 2000);
        }
      };

      ws.onerror = (error) => {
        console.error('[WS] Error:', error);
      };
    };

    connect();

    // Heartbeat
    const heartbeat = setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'PING' }));
      }
    }, 30000);

    return () => {
      shouldReconnectRef.current = false;
      clearInterval(heartbeat);
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      wsRef.current?.close();
    };
  }, []);

  const send = useCallback((msg: WSMessage) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg));
      return true;
    } else {
      console.error('[Blackjack] Error: Not connected, readyState:', wsRef.current?.readyState);
      return false;
    }
  }, []);

  const login = useCallback((player: PlayerData, credentials: Credentials) => {
    playerRef.current = player;
    setBalance(player.balance);
    credentialsRef.current = credentials;
    setLoggedIn(false);
    const ws = wsRef.current;
    // 連線尚未開啟時，由 onopen 登入
    if (ws?.readyState === WebSocket.OPEN) {
      sendLogin(ws, credentials).catch(() => setLastError('登入失敗，請重新登入'));
    }
  }, []);

  const logout = useCallback(() => {
    playerRef.current = null;
    credentialsRef.current = noCredentials;
    setLoggedIn(false);
    setBalance(null);
    setRoom(null);
    setResults(null);
    setLastCard(null);
    setDealerCards([]);
    // Hub 的連線一旦登入就綁定帳號，關掉後由 onclose 重連成未登入的新連線
    wsRef.current?.close();
  }, []);

  const createRoom = useCallback((settings?: Partial<{ minBet: number; maxBet: number; maxPlayers: number }>) => {
    send({ type: 'CREATE_ROOM', data: { settings } });
  }, [send]);

  const joinRoom = useCallback((roomId: string) => {
    send({ type: 'JOIN_ROOM', data: { roomId } });
  }, [send]);

  const leaveRoom = useCallback(() => {
    send({ type: 'LEAVE_ROOM' });
  }, [send]);

  const getRooms = useCallback(() => {
    send({ type: 'GET_ROOMS' });
  }, [send]);

  const startBetting = useCallback(() => {
    send({ type: 'START_BETTING' });
  }, [send]);

  const placeBet = useCallback((amount: number) => {
    send({ type: 'PLACE_BET', data: { amount } });
  }, [send]);

  const hit = useCallback(() => {
    send({ type: 'HIT' });
  }, [send]);

  const stand = useCallback(() => {
    send({ type: 'STAND' });
  }, [send]);

  const double = useCallback(() => {
    send({ type: 'DOUBLE' });
  }, [send]);

  const split = useCallback(() => {
    send({ type: 'SPLIT' });
  }, [send]);

  const rebuy = useCallback(() => {
    send({ type: 'REBUY' });
  }, [send]);

  return {
    connected,
    loggedIn,
    room,
    rooms,
    results,
    balance,
    lastError,
    lastCard,
    dealerCards,
    login,
    logout,
    createRoom,
    joinRoom,
    leaveRoom,
    getRooms,
    startBetting,
    placeBet,
    hit,
    stand,
    double,
    split,
    rebuy
  };
}
