/**
 * JWT 驗證共用工具：解析、以 JWKS 取公鑰驗簽、檢查時間欄位。
 */

const MAX_TOKEN_LENGTH = 4096;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const JWKS_TTL_MS = 10 * 60 * 1000;
export const CLOCK_SKEW_SECONDS = 30;

const ALGORITHMS = {
  ES256: {
    importParams: { name: 'ECDSA', namedCurve: 'P-256' },
    verifyParams: { name: 'ECDSA', hash: 'SHA-256' },
    pick: (k) => ({ kty: k.kty, crv: k.crv, x: k.x, y: k.y }),
  },
  RS256: {
    importParams: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    verifyParams: { name: 'RSASSA-PKCS1-v1_5' },
    pick: (k) => ({ kty: k.kty, n: k.n, e: k.e }),
  },
};

/** 驗證失敗；訊息會原樣回給客戶端。 */
export class TicketError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TicketError';
  }
}

export function base64UrlToBytes(segment) {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function decodeJson(segment, message) {
  try {
    const value = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)));
    if (value === null || typeof value !== 'object') throw new Error('not an object');
    return value;
  } catch {
    throw new TicketError(message);
  }
}

/**
 * 驗簽並回傳 payload 與原始 body 段；不檢查任何 claim。
 * @param {string} token
 * @param {{ algorithm: 'ES256' | 'RS256', keys: () => Promise<object[]>, messages: Record<string, string> }} options
 */
export async function verifySignature(token, { algorithm, keys, messages }) {
  if (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH || !TOKEN_PATTERN.test(token)) {
    throw new TicketError(messages.format);
  }
  const [head, body, signature] = token.split('.');
  const header = decodeJson(head, messages.format);
  if (header.alg !== algorithm) throw new TicketError(messages.algorithm);

  const jwk = (await keys()).find((k) => k.kid === header.kid);
  if (!jwk) throw new TicketError(messages.key);

  const alg = ALGORITHMS[algorithm];
  const key = await crypto.subtle.importKey('jwk', alg.pick(jwk), alg.importParams, false, ['verify']);
  const valid = await crypto.subtle.verify(
    alg.verifyParams,
    key,
    base64UrlToBytes(signature),
    new TextEncoder().encode(`${head}.${body}`),
  );
  if (!valid) throw new TicketError(messages.signature);
  return { payload: decodeJson(body, messages.format), body };
}

/** 取 JWKS 並快取 10 分鐘；取不到時丟出 TicketError。 */
export function jwksFetcher(url, label) {
  let cache = null;
  return async () => {
    if (cache && cache.expiresAt > Date.now()) return cache.keys;
    let res;
    try {
      res = await fetch(url);
    } catch {
      throw new TicketError(`無法取得${label}公鑰（連線失敗）`);
    }
    if (!res.ok) throw new TicketError(`無法取得${label}公鑰（HTTP ${res.status}）`);
    const { keys } = await res.json();
    if (!Array.isArray(keys)) throw new TicketError(`無法取得${label}公鑰（格式錯誤）`);
    cache = { keys, expiresAt: Date.now() + JWKS_TTL_MS };
    return keys;
  };
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
