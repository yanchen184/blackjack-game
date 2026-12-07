/**
 * 遊戲王大廳統一帳號：登入頁、session 與票證由大廳提供，身分由 Game Hub 驗票後決定。
 */

export const LOBBY_ORIGIN: string = import.meta.env.VITE_LOBBY_ORIGIN?.trim() || 'https://game.yanchen.app';
/** 大廳 games.json 的遊戲 id，也是票證的 aud。 */
export const LOBBY_GAME_ID = 'blackjack';

export interface LobbyUser {
  id: string;
  name: string;
}

interface LobbySdk {
  session(): Promise<{ user: LobbyUser | null }>;
  ticket(gameId: string): Promise<{ ticket: string }>;
  loginUrl(returnTo?: string): string;
  logout(): Promise<unknown>;
}

let sdkPromise: Promise<LobbySdk> | null = null;

function loadSdk(): Promise<LobbySdk> {
  sdkPromise ??= (import(/* @vite-ignore */ `${LOBBY_ORIGIN}/sdk/yc-game-auth.js`) as Promise<LobbySdk>).catch((e: unknown) => {
    sdkPromise = null;
    throw e;
  });
  return sdkPromise;
}

/** 讀大廳 session；沒登入大廳回 null，連不上大廳時丟出錯誤。 */
export async function lobbySession(): Promise<LobbyUser | null> {
  return (await (await loadSdk()).session()).user;
}

/** 向大廳要一張給 21 點的 5 分鐘票證；未登入大廳時丟出錯誤。 */
export async function lobbyTicket(): Promise<string> {
  return (await (await loadSdk()).ticket(LOBBY_GAME_ID)).ticket;
}

/** 轉到大廳登入頁，登入後回到目前網址。 */
export async function goToLobbyLogin(): Promise<void> {
  location.assign((await loadSdk()).loginUrl(location.href));
}

export async function lobbyLogout(): Promise<void> {
  await (await loadSdk()).logout();
}
