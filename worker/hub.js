/**
 * 21 點 Game Hub：單一 Durable Object，持有所有房間與 WebSocket 連線。
 * 房間只在記憶體；玩家餘額、戰績與用過的大廳票證存在 storage。
 */
import { DurableObject } from 'cloudflare:workers';
import { AuthError, googleKeys, verifyGoogleIdToken } from './auth/google.js';
import { TicketError } from './auth/jwt.js';
import { lobbyKeys, verifyLobbyTicket } from './auth/lobby.js';
import * as blackjack from './game/room.js';
import { PlayerStore } from './players.js';
import { fixedShuffle } from './test-deck.js';

const VERSION = '4.1.0';
const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app';
const DEFAULT_FIREBASE_PROJECT = 'game-hub-d2bbf';
const DEFAULT_RECONNECT_TIMEOUT_MS = 30_000;
/** 結算畫面停留時間；GAME_RESULT 以 nextRoundInMs 告訴前端倒數。 */
const RESULT_HOLD_MS = 8_000;
const LOBBY_GAME_ID = 'blackjack';
const OPEN = 1;

const JSON_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });

export class BlackjackHub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.testMode = env.TEST_MODE === '1';
    this.reconnectTimeoutMs = Number(env.RECONNECT_TIMEOUT_MS) || DEFAULT_RECONNECT_TIMEOUT_MS;
    this.issuer = (env.LOBBY_ORIGIN || DEFAULT_LOBBY_ORIGIN).replace(/\/+$/, '');
    this.firebaseProject = env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT;
    this.googleKeys = googleKeys();
    this.storageDown = false;
    this.players = new PlayerStore(ctx.storage, () => this.storageDown);
    this.clear([]);
  }

  /** 清空房間、連線與計時器；generation 遞增讓舊的計時器失效。 */
  clear(cards, exact = false) {
    this.generation = (this.generation ?? 0) + 1;
    this.rooms = new Map(); // roomId -> room
    this.sockets = new Map(); // playerId -> { ws, roomId, playerName, balance, reconnectTimer }
    this.connections = new Set();
    this.lobbyKeys = lobbyKeys(this.issuer);
    this.shuffle = cards.length > 0 ? fixedShuffle(cards, { exact }) : undefined;
  }

  later(ms, fn) {
    const generation = this.generation;
    return setTimeout(() => {
      if (generation === this.generation) fn();
    }, ms);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'OPTIONS') return new Response(null, { headers: JSON_HEADERS });
    if (pathname === '/health') {
      return json({ name: 'Blackjack Game Hub', version: VERSION, status: 'running', rooms: this.rooms.size, timestamp: new Date().toISOString() });
    }
    if (pathname === '/ws/blackjack') return this.acceptSocket(request);
    if (pathname === '/api/blackjack/login' && request.method === 'POST') return this.restLogin(request);
    if (pathname === '/api/blackjack/rooms' && request.method === 'GET') return json({ rooms: this.roomList() });
    if (this.testMode && pathname.startsWith('/__test/')) return this.testEndpoint(pathname, request);
    return json({ error: 'Not found' }, 404);
  }

  // ---------- 登入 ----------

  /** 驗證登入憑證並載入玩家；lobbyTicket 的玩家 ID 為 `lobby-<大廳帳號 id>`，idToken 為 Firebase UID。 */
  async authenticate(credentials) {
    const data = credentials && typeof credentials === 'object' ? credentials : {};
    if (data.lobbyTicket !== undefined) {
      const { id, name } = await verifyLobbyTicket(data.lobbyTicket, {
        issuer: this.issuer,
        audience: LOBBY_GAME_ID,
        keys: this.lobbyKeys,
        consume: (ticketId, expiresAt) => this.consumeTicket(ticketId, expiresAt),
      });
      return this.players.login(`lobby-${id}`, name);
    }
    const { uid, name } = await this.verifyIdToken(data.idToken);
    return this.players.login(uid, name);
  }

  async verifyIdToken(idToken) {
    if (typeof idToken !== 'string' || idToken === '') throw new AuthError('Missing authentication token');
    if (this.testMode && idToken.startsWith('test-')) {
      const uid = idToken.split('.')[0];
      return { uid, name: uid };
    }
    return verifyGoogleIdToken(idToken, { projectId: this.firebaseProject, keys: this.googleKeys });
  }

  /** 記錄用過的票證到過期為止；同一張再用一次丟出 TicketError。 */
  async consumeTicket(ticketId, expiresAt) {
    const now = Math.floor(Date.now() / 1000);
    const key = `ticket:${ticketId}`;
    const used = await this.ctx.storage.get(key);
    if (used !== undefined && used >= now) throw new TicketError('票證已使用過');
    await this.ctx.storage.put(key, expiresAt);
    const expired = [...(await this.ctx.storage.list({ prefix: 'ticket:' }))]
      .filter(([, until]) => until < now)
      .map(([k]) => k);
    if (expired.length > 0) await this.ctx.storage.delete(expired);
  }

  async restLogin(request) {
    let body;
    try {
      body = await request.json();
    } catch {
      return json({ error: 'Invalid JSON' }, 400);
    }
    if (body?.lobbyTicket === undefined && !body?.idToken) {
      return json({ error: 'lobbyTicket or idToken is required' }, 400);
    }
    try {
      const player = await this.authenticate(body);
      console.log('[Blackjack] REST login:', player.id);
      return json({ success: true, player });
    } catch (error) {
      if (error instanceof TicketError) return json({ error: error.message }, 401);
      console.error('[Blackjack] REST login failed:', error.message);
      return json({ error: 'Login failed' }, 500);
    }
  }

  // ---------- WebSocket ----------

  acceptSocket(request) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'Expected WebSocket' }, 426);
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    this.connections.add(ws);
    const session = { playerId: null };

    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : new TextDecoder().decode(event.data));
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      // LOGIN 的內容含登入憑證，不寫進 log
      console.log(`[Blackjack] ${String(msg.type)}`, msg.type === 'LOGIN' ? '' : JSON.stringify(msg.data ?? ''));
      try {
        if (msg.type === 'LOGIN') this.login(ws, session, msg.data);
        else if (session.playerId) this.handleMessage(ws, session.playerId, msg);
        else send(ws, { type: 'ERROR', message: 'Please login first' });
      } catch (error) {
        console.error('[Blackjack] Message error:', error.message);
      }
    });
    const closed = () => {
      this.connections.delete(ws);
      if (session.playerId) this.disconnect(ws, session.playerId);
    };
    ws.addEventListener('close', closed);
    ws.addEventListener('error', closed);
    return new Response(null, { status: 101, webSocket: client });
  }

  login(ws, session, data) {
    const generation = this.generation;
    this.authenticate(data)
      .then((player) => {
        if (ws.readyState !== OPEN || generation !== this.generation) return;
        session.playerId = player.id;

        // 同帳號再次登入時接手先前連線的座位
        const previous = this.sockets.get(player.id);
        clearTimeout(previous?.reconnectTimer);
        const reconnected = Boolean(previous?.roomId) && !previous.ws;
        this.sockets.set(player.id, {
          ws,
          roomId: previous ? previous.roomId : null,
          playerName: player.name,
          balance: player.balance,
        });

        const seat = previous?.roomId ? this.rooms.get(previous.roomId) : null;
        const mySeat = seat?.players.find((p) => p.id === player.id);
        if (mySeat) mySeat.disconnectedUntil = null;
        send(ws, { type: 'LOGGED_IN', playerId: player.id, room: seat ? blackjack.getRoomStateForClient(seat, player.id) : null });
        if (seat && reconnected) {
          this.broadcast(seat.id, { type: 'PLAYER_RECONNECTED', playerId: player.id, room: blackjack.getRoomStateForClient(seat) }, player.id);
        }
      })
      .catch((error) => {
        console.error('[Blackjack] Login failed:', error.message);
        if (error instanceof TicketError) {
          send(ws, { type: 'ERROR', code: 'LOBBY_TICKET_INVALID', message: error.message });
          return;
        }
        send(ws, { type: 'ERROR', message: 'Login failed' });
      });
  }

  disconnect(ws, playerId) {
    const info = this.sockets.get(playerId);
    if (!info || info.ws !== ws) return;
    console.log(`[Blackjack] Player ${playerId} disconnected`);
    if (!info.roomId) {
      this.sockets.delete(playerId);
      return;
    }
    // 保留座位，讓玩家在時限內重新登入接回牌局
    info.ws = null;
    const room = this.rooms.get(info.roomId);
    const seat = room?.players.find((p) => p.id === playerId);
    if (seat) seat.disconnectedUntil = Date.now() + this.reconnectTimeoutMs;
    this.broadcast(info.roomId, {
      type: 'PLAYER_DISCONNECTED',
      playerId,
      timeoutMs: this.reconnectTimeoutMs,
      room: room ? blackjack.getRoomStateForClient(room) : undefined,
    }, playerId);
    info.reconnectTimer = this.later(this.reconnectTimeoutMs, () => {
      if (this.sockets.get(playerId) !== info) return;
      this.sockets.delete(playerId);
      this.leaveRoom(info.roomId, playerId, 'timeout').catch((error) => console.error(`[Blackjack] Leave failed for ${playerId}:`, error.message));
      console.log(`[Blackjack] Player ${playerId} removed after reconnect timeout`);
    });
  }

  // ---------- 房間與牌局 ----------

  broadcast(roomId, message, excludePlayerId = null) {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const text = JSON.stringify(message);
    for (const player of room.players) {
      if (player.id === excludePlayerId) continue;
      const ws = this.sockets.get(player.id)?.ws;
      if (ws?.readyState === OPEN) ws.send(text);
    }
  }

  sendTo(playerId, message) {
    const ws = this.sockets.get(playerId)?.ws;
    if (ws?.readyState === OPEN) send(ws, message);
  }

  roomList() {
    return [...this.rooms.values()].map((room) => ({
      id: room.id,
      playerCount: room.players.length,
      maxPlayers: room.settings.maxPlayers,
      minBet: room.settings.minBet,
      maxBet: room.settings.maxBet,
      phase: room.phase,
      hostName: room.players.find((p) => p.id === room.hostId)?.name || 'Unknown',
    }));
  }

  notifyTurn(room) {
    const current = room.players[room.currentPlayerIndex];
    if (current) this.sendTo(current.id, { type: 'YOUR_TURN', room: blackjack.getRoomStateForClient(room, current.id) });
  }

  dealRound(room) {
    blackjack.dealInitialCards(room, this.shuffle);
    this.broadcast(room.id, { type: 'CARDS_DEALT', room: blackjack.getRoomStateForClient(room) });
    if (room.phase === blackjack.PHASE.PLAYING) this.notifyTurn(room);
    else if (room.phase === blackjack.PHASE.DEALER) this.dealerTurn(room);
  }

  /** 餘額低於最低注時重領起始籌碼。 */
  async rebuy(ws, playerId, info) {
    const room = info.roomId ? this.rooms.get(info.roomId) : null;
    const seat = room?.players.find((p) => p.id === playerId);
    const minBet = room ? room.settings.minBet : blackjack.validateSettings().minBet;
    const balance = seat ? seat.balance : info.balance;
    if (balance >= minBet) throw new Error('Balance is enough to play');
    const updated = await this.players.rebuy(playerId);
    info.balance = updated;
    if (seat) {
      seat.balance = updated;
      blackjack.rejoinBetting(room, playerId);
      this.broadcast(room.id, { type: 'BALANCE_UPDATED', playerId, balance: updated, room: blackjack.getRoomStateForClient(room) }, playerId);
    }
    send(ws, { type: 'BALANCE_UPDATED', playerId, balance: updated, room: room ? blackjack.getRoomStateForClient(room, playerId) : undefined });
  }

  /** 牌局進行中離開的玩家輸掉下注，寫入餘額與戰績。 */
  async forfeit(room, playerId) {
    const forfeited = blackjack.forfeitBet(room, playerId);
    if (!forfeited) return;
    const info = this.sockets.get(playerId);
    if (info) info.balance = forfeited.balance;
    try {
      await this.players.saveRound(playerId, forfeited.balance, forfeited.result);
    } catch (error) {
      console.error(`[Blackjack] Failed to save forfeit for ${playerId}:`, error.message);
    }
  }

  /** 移除玩家，讓其餘玩家的牌局繼續。 */
  async leaveRoom(roomId, playerId, reason = 'left') {
    const room = this.rooms.get(roomId);
    if (!room) return;
    const playerName = room.players.find((p) => p.id === playerId)?.name;
    const generation = this.generation;
    await this.forfeit(room, playerId);
    if (generation !== this.generation || !room.players.some((p) => p.id === playerId)) return;
    const turnBefore = room.players[room.currentPlayerIndex]?.id;
    blackjack.removePlayer(room, playerId);
    if (room.players.length === 0) {
      this.rooms.delete(room.id);
      return;
    }
    this.broadcast(room.id, { type: 'PLAYER_LEFT', playerId, playerName, reason, room: blackjack.getRoomStateForClient(room) });
    if (room.phase === blackjack.PHASE.BETTING && blackjack.allPlayersBet(room)) {
      this.dealRound(room);
    } else if (room.phase === blackjack.PHASE.DEALER && !room.settling) {
      this.dealerTurn(room);
    } else if (room.phase === blackjack.PHASE.PLAYING && room.players[room.currentPlayerIndex]?.id !== turnBefore) {
      this.notifyTurn(room);
    }
  }

  /** 玩家行動後：輪到莊家就結算，否則通知目前輪到的玩家。 */
  afterAction(room, actorId, { notifySameActor }) {
    if (room.phase === blackjack.PHASE.DEALER) {
      this.dealerTurn(room);
      return;
    }
    const current = room.players[room.currentPlayerIndex];
    if (current && (notifySameActor || current.id !== actorId)) this.notifyTurn(room);
  }

  seatFor(ws, playerId) {
    const info = this.sockets.get(playerId);
    if (!info || !info.roomId) {
      send(ws, { type: 'ERROR', message: 'Not in a room' });
      return null;
    }
    const room = this.rooms.get(info.roomId);
    return room ? { info, room } : null;
  }

  newSeat(playerId, info) {
    return { id: playerId, name: info.playerName, balance: info.balance, bet: 0, hand: [], handValue: 0, status: 'waiting', isReady: false, splitHand: null, activeHand: 0 };
  }

  handleMessage(ws, playerId, { type, data }) {
    const payload = data && typeof data === 'object' ? data : {};
    const fail = (message) => send(ws, { type: 'ERROR', message });

    switch (type) {
      case 'CREATE_ROOM': {
        const info = this.sockets.get(playerId);
        if (!info) return fail('Not logged in');
        if (info.roomId) return fail('Already in a room');
        let settings;
        try {
          settings = blackjack.validateSettings(payload.settings);
        } catch (error) {
          return fail(error.message);
        }
        let room = blackjack.createRoom(playerId, settings);
        while (this.rooms.has(room.id)) room = blackjack.createRoom(playerId, settings);
        room.players.push(this.newSeat(playerId, info));
        this.rooms.set(room.id, room);
        info.roomId = room.id;
        send(ws, { type: 'ROOM_CREATED', room: blackjack.getRoomStateForClient(room, playerId) });
        return;
      }

      case 'JOIN_ROOM': {
        const info = this.sockets.get(playerId);
        const room = this.rooms.get(payload.roomId);
        if (!info) return fail('Not logged in');
        if (info.roomId) return fail('Already in a room');
        if (!room) return fail('Room not found');
        if (room.players.length >= room.settings.maxPlayers) return fail('Room is full');
        if (room.settling || (room.phase !== 'waiting' && room.phase !== 'result')) return fail('Game in progress');
        room.players.push(this.newSeat(playerId, info));
        info.roomId = room.id;
        send(ws, { type: 'ROOM_JOINED', room: blackjack.getRoomStateForClient(room, playerId) });
        this.broadcast(room.id, {
          type: 'PLAYER_JOINED',
          player: { id: playerId, name: info.playerName, balance: info.balance },
          room: blackjack.getRoomStateForClient(room),
        }, playerId);
        return;
      }

      case 'LEAVE_ROOM': {
        const info = this.sockets.get(playerId);
        if (!info || !info.roomId) return fail('Not in a room');
        const roomId = info.roomId;
        info.roomId = null;
        this.leaveRoom(roomId, playerId).then(() => send(ws, { type: 'LEFT_ROOM', balance: info.balance }));
        return;
      }

      case 'REBUY': {
        const info = this.sockets.get(playerId);
        if (!info) return fail('Not logged in');
        this.rebuy(ws, playerId, info).catch((error) => fail(error.message));
        return;
      }

      case 'START_BETTING': {
        const info = this.sockets.get(playerId);
        if (!info || !info.roomId) return fail('Not in a room');
        const room = this.rooms.get(info.roomId);
        if (!room || room.hostId !== playerId) return fail('Only host can start');
        try {
          blackjack.startBetting(room);
          this.broadcast(room.id, { type: 'BETTING_STARTED', room: blackjack.getRoomStateForClient(room) });
        } catch (error) {
          fail(error.message);
        }
        return;
      }

      case 'PLACE_BET': {
        const seat = this.seatFor(ws, playerId);
        if (!seat) return;
        try {
          blackjack.placeBet(seat.room, playerId, payload.amount);
          this.broadcast(seat.room.id, { type: 'BET_PLACED', playerId, amount: payload.amount, room: blackjack.getRoomStateForClient(seat.room) });
          if (blackjack.allPlayersBet(seat.room)) this.dealRound(seat.room);
        } catch (error) {
          fail(error.message);
        }
        return;
      }

      case 'HIT':
      case 'DOUBLE': {
        const seat = this.seatFor(ws, playerId);
        if (!seat) return;
        try {
          const act = type === 'HIT' ? blackjack.playerHit : blackjack.playerDouble;
          const { room, card } = act(seat.room, playerId);
          this.broadcast(room.id, { type: type === 'HIT' ? 'PLAYER_HIT' : 'PLAYER_DOUBLE', playerId, card, room: blackjack.getRoomStateForClient(room) });
          this.afterAction(room, playerId, { notifySameActor: type === 'DOUBLE' });
        } catch (error) {
          fail(error.message);
        }
        return;
      }

      case 'SPLIT': {
        const seat = this.seatFor(ws, playerId);
        if (!seat) return;
        try {
          const { room, cards } = blackjack.playerSplit(seat.room, playerId);
          this.broadcast(room.id, { type: 'PLAYER_SPLIT', playerId, cards, room: blackjack.getRoomStateForClient(room) });
          this.afterAction(room, playerId, { notifySameActor: true });
        } catch (error) {
          fail(error.message);
        }
        return;
      }

      case 'STAND': {
        const seat = this.seatFor(ws, playerId);
        if (!seat) return;
        try {
          const room = blackjack.playerStand(seat.room, playerId);
          this.broadcast(room.id, { type: 'PLAYER_STAND', playerId, room: blackjack.getRoomStateForClient(room) });
          this.afterAction(room, playerId, { notifySameActor: true });
        } catch (error) {
          fail(error.message);
        }
        return;
      }

      case 'GET_ROOMS':
        send(ws, { type: 'ROOM_LIST', rooms: this.roomList() });
        return;

      case 'PING':
        send(ws, { type: 'PONG' });
        return;
    }
  }

  async dealerTurn(room) {
    const generation = this.generation;
    room.settling = true;
    try {
      await this.settleRound(room, generation);
    } catch (error) {
      if (generation !== this.generation) return;
      console.error(`[Blackjack] Round cancelled in room ${room.id}:`, error.message);
      room.settling = false;
      this.resetRound(room);
    }
  }

  async settleRound(room, generation) {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    await wait(1000);
    if (generation !== this.generation) return;

    const { room: updated, drawnCards } = blackjack.dealerPlay(room);
    this.broadcast(room.id, { type: 'DEALER_TURN', drawnCards, room: blackjack.getRoomStateForClient(updated) });

    await wait(1500);
    if (generation !== this.generation) return;

    const results = blackjack.calculateResults(updated);
    for (const player of updated.players) {
      const result = results.find((r) => r.playerId === player.id);
      if (!result) continue;
      try {
        await this.players.saveRound(player.id, player.balance, result);
      } catch (error) {
        console.error(`[Blackjack] Failed to save round for ${player.id}:`, error.message);
      }
      const info = this.sockets.get(player.id);
      if (info) info.balance = player.balance;
    }
    if (generation !== this.generation) return;

    room.settling = false;
    this.broadcast(room.id, { type: 'GAME_RESULT', results, nextRoundInMs: RESULT_HOLD_MS, room: blackjack.getRoomStateForClient(updated) });

    // 停留 RESULT_HOLD_MS 後回到等待，除非房主已經開了下一局
    const { roundNumber } = room;
    this.later(RESULT_HOLD_MS, () => {
      if (room.roundNumber === roundNumber) this.resetRound(room);
    });
  }

  resetRound(room) {
    blackjack.resetForNextRound(room);
    this.broadcast(room.id, { type: 'ROUND_RESET', room: blackjack.getRoomStateForClient(room) });
  }

  // ---------- 測試端點（只在 TEST_MODE=1 時開放） ----------

  async testEndpoint(pathname, request) {
    const body = request.method === 'POST' ? await request.json() : {};
    if (pathname === '/__test/reset') {
      for (const ws of this.connections) {
        try {
          ws.close(1012, 'reset');
        } catch {
          // 已關閉的連線
        }
      }
      this.clear(String(body.cards ?? '').split(' ').filter(Boolean), Boolean(body.exact));
      this.storageDown = false;
      await this.ctx.storage.deleteAll();
      return json({ ok: true });
    }
    if (pathname === '/__test/storage') {
      this.storageDown = Boolean(body.down);
      return json({ ok: true });
    }
    if (pathname === '/__test/players') {
      if (request.method === 'POST') {
        await this.ctx.storage.put(`player:${body.id}`, body.record);
        return json({ ok: true });
      }
      const players = Object.fromEntries(
        [...(await this.ctx.storage.list({ prefix: 'player:' }))].map(([key, value]) => [key.slice('player:'.length), value]),
      );
      return json({ players });
    }
    return json({ error: 'Not found' }, 404);
  }
}

function send(ws, message) {
  if (ws.readyState === OPEN) ws.send(JSON.stringify(message));
}
