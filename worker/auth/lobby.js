/**
 * 遊戲王大廳票證驗證：ES256 JWT，公鑰取自大廳的 /.well-known/jwks.json。
 */
import { CLOCK_SKEW_SECONDS, TicketError, jwksFetcher, sha256Hex, verifySignature } from './jwt.js';

const DEFAULT_NAME = '大廳玩家';
/** 大廳帳號 id 是 UUID；限制字元，才能安全地當儲存鍵。 */
const ACCOUNT_ID = /^[A-Za-z0-9-]{1,64}$/;

const MESSAGES = {
  format: '票證格式錯誤',
  algorithm: '票證演算法不符',
  key: '找不到對應的大廳公鑰',
  signature: '票證簽章無效',
};

/**
 * @param {string} ticket
 * @param {{ issuer: string, audience: string, keys: () => Promise<object[]>, consume: (id: string, expiresAt: number) => Promise<void> }} options
 * @returns {Promise<{ id: string, name: string }>}
 */
export async function verifyLobbyTicket(ticket, { issuer, audience, keys, consume }) {
  const { payload, body } = await verifySignature(ticket, { algorithm: 'ES256', keys, messages: MESSAGES });
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== issuer) throw new TicketError('票證簽發者不符');
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audiences.includes(audience)) throw new TicketError('票證不是給這款遊戲的');
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError('票證已過期');
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError('票證時間無效');
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new TicketError('票證缺少帳號');
  if (!ACCOUNT_ID.test(payload.sub)) throw new TicketError('票證帳號格式不符');

  const id = typeof payload.jti === 'string' && payload.jti !== '' ? `jti:${payload.jti}` : `payload:${await sha256Hex(body)}`;
  await consume(id, payload.exp + CLOCK_SKEW_SECONDS);

  const name = typeof payload.name === 'string' && payload.name.trim() !== '' ? payload.name.trim() : DEFAULT_NAME;
  return { id: payload.sub, name };
}

/** issuer 是大廳 origin（去掉結尾斜線）。 */
export function lobbyKeys(issuer) {
  return jwksFetcher(`${issuer}/.well-known/jwks.json`, '大廳');
}
