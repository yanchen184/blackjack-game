/**
 * Blackjack API Client
 * Version: 1.0.0
 */

import type { PlayerData, RoomListItem } from './types';

const API_URL = import.meta.env.VITE_API_URL || 'https://love-letter-server-production.up.railway.app';

/**
 * Login or create player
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
