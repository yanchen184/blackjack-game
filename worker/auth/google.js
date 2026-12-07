/**
 * Firebase Authentication ID token 驗證（RS256，公鑰取自 Google securetoken JWKS）。
 */
import { CLOCK_SKEW_SECONDS, jwksFetcher, verifySignature } from './jwt.js';

const JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const MESSAGES = { format: 'format', algorithm: 'algorithm', key: 'key', signature: 'signature' };

export class AuthError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AuthError';
  }
}

/**
 * @param {string} token
 * @param {{ projectId: string, keys: () => Promise<object[]> }} options
 * @returns {Promise<{ uid: string, name: string }>}
 */
export async function verifyGoogleIdToken(token, { projectId, keys }) {
  let payload;
  try {
    ({ payload } = await verifySignature(token, { algorithm: 'RS256', keys, messages: MESSAGES }));
  } catch (error) {
    throw new AuthError(`Invalid authentication token (${error.message})`);
  }
  const now = Math.floor(Date.now() / 1000);
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) throw new AuthError('Invalid authentication token (iss)');
  if (payload.aud !== projectId) throw new AuthError('Invalid authentication token (aud)');
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) throw new AuthError('Invalid authentication token (exp)');
  if (typeof payload.iat !== 'number' || payload.iat - CLOCK_SKEW_SECONDS > now) throw new AuthError('Invalid authentication token (iat)');
  if (typeof payload.sub !== 'string' || !/^[A-Za-z0-9]{1,128}$/.test(payload.sub)) throw new AuthError('Invalid authentication token (sub)');

  const email = typeof payload.email === 'string' ? payload.email : '';
  const name = (typeof payload.name === 'string' && payload.name.trim()) || email.split('@')[0] || 'Player';
  return { uid: payload.sub, name };
}

export function googleKeys() {
  return jwksFetcher(JWKS_URL, 'Google ');
}
