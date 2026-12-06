/**
 * Blackjack API Client
 * Version: 2.0.0
 */

import type { PlayerData, RoomListItem } from './types';

const API_URL = import.meta.env.VITE_API_URL || 'https://love-letter-server-production.up.railway.app';

/**
 * Login with Firebase ID Token
 * 用 Firebase UID 作為固定的 playerId，餘額跨裝置同步
 */
export async function loginPlayerWithToken(idToken: string): Promise<PlayerData> {
  return postLogin({ idToken });
}

/**
 * Login with a 遊戲王大廳 ticket
 * Hub 驗票後以 lobby-<大廳帳號 ID> 作為 playerId
 */
export async function loginPlayerWithLobbyTicket(lobbyTicket: string): Promise<PlayerData> {
  return postLogin({ lobbyTicket });
}

async function postLogin(body: Record<string, string>): Promise<PlayerData> {
  const response = await fetch(`${API_URL}/api/blackjack/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || 'Login failed');
  }

  const data = await response.json();
  return data.player;
}

/**
 * @deprecated Use loginPlayerWithToken instead
 * Login or create player (legacy - for backwards compatibility)
 */
export async function loginPlayer(playerName: string): Promise<PlayerData> {
  const response = await fetch(`${API_URL}/api/blackjack/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ playerName })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.error || 'Login failed');
  }

  const data = await response.json();
  return data.player;
}

/**
 * Get room list
 */
export async function getRooms(): Promise<RoomListItem[]> {
  const response = await fetch(`${API_URL}/api/blackjack/rooms`);

  if (!response.ok) {
    throw new Error('Failed to get rooms');
  }

  const data = await response.json();
  return data.rooms;
}

/**
 * Check server health
 */
export async function checkHealth(): Promise<boolean> {
  try {
    const response = await fetch(`${API_URL}/health`);
    return response.ok;
  } catch {
    return false;
  }
}
