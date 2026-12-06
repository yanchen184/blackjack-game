/**
 * WebSocket Hook for Blackjack
 * Version: 1.0.0
 */

import { useRef, useCallback, useEffect, useState } from 'react';
import type { WSMessage, PlayerData, RoomState, RoomListItem, GameResult, Card } from '../types';
import { getIdToken } from '../firebase';

const WS_URL = import.meta.env.VITE_WS_URL || 'wss://love-letter-server-production.up.railway.app';

interface UseWebSocketReturn {
  connected: boolean;
  loggedIn: boolean;
  room: RoomState | null;
  rooms: RoomListItem[];
  results: GameResult[] | null;
  lastError: string | null;
  lastCard: Card | null;
  dealerCards: Card[];
  // Actions
  login: (player: PlayerData) => void;
  createRoom: (settings?: Partial<{ minBet: number; maxBet: number; maxPlayers: number }>) => void;
  joinRoom: (roomId: string) => void;
  leaveRoom: () => void;
  getRooms: () => void;
  startBetting: () => void;
  placeBet: (amount: number) => void;
  hit: () => void;
  stand: () => void;
  double: () => void;
}

async function sendLogin(ws: WebSocket): Promise<void> {
  const idToken = await getIdToken();
  if (idToken && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: 'LOGIN', data: { idToken } }));
  }
}

export function useWebSocket(): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const playerRef = useRef<PlayerData | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldReconnectRef = useRef(true);

  const [connected, setConnected] = useState(false);
  const [loggedIn, setLoggedIn] = useState(false);
  const [room, setRoom] = useState<RoomState | null>(null);
  const [rooms, setRooms] = useState<RoomListItem[]>([]);
  const [results, setResults] = useState<GameResult[] | null>(null);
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
          sendLogin(ws).catch(() => setLastError('登入失敗，請重新登入'));
        }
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
              setRoom(msg.room ?? null);
              if (!msg.room) {
                setResults(null);
                setLastCard(null);
                setDealerCards([]);
              }
              break;

            case 'ROOM_CREATED':
            case 'ROOM_JOINED':
              if (msg.room) {
                setRoom(msg.room);
                setResults(null);
              }
              break;

            case 'LEFT_ROOM':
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
                setRoom(msg.room);
                if (msg.type === 'ROUND_RESET' || msg.type === 'BETTING_STARTED') {
                  setResults(null);
                  setLastCard(null);
                  setDealerCards([]);
                }
              }
              break;

            case 'PLAYER_HIT':
            case 'PLAYER_DOUBLE':
              if (msg.room) setRoom(msg.room);
              if (msg.card) setLastCard(msg.card);
              break;

            case 'DEALER_TURN':
              if (msg.room) setRoom(msg.room);
              if (msg.drawnCards) setDealerCards(msg.drawnCards);
              break;

            case 'GAME_RESULT':
              if (msg.room) setRoom(msg.room);
              if (msg.results) setResults(msg.results);
              // Update local player balance
              if (playerRef.current && msg.room) {
                const me = msg.room.players.find(p => p.id === playerRef.current?.id);
                if (me) {
                  playerRef.current.balance = me.balance;
                }
              }
              break;

            case 'ERROR':
              setLastError(msg.message || 'Unknown error');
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

  const login = useCallback((player: PlayerData) => {
    playerRef.current = player;
    setLoggedIn(false);
    const ws = wsRef.current;
    // 連線尚未開啟時，由 onopen 登入
    if (ws?.readyState === WebSocket.OPEN) {
      sendLogin(ws).catch(() => setLastError('登入失敗，請重新登入'));
    }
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

  return {
    connected,
    loggedIn,
    room,
    rooms,
    results,
    lastError,
    lastCard,
    dealerCards,
    login,
    createRoom,
    joinRoom,
    leaveRoom,
    getRooms,
    startBetting,
    placeBet,
    hit,
    stand,
    double
  };
}
