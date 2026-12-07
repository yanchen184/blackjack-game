/**
 * 入口：API、WebSocket 與健康檢查交給 BlackjackHub，其餘由靜態資源（dist）回應。
 */
export { BlackjackHub } from './hub.js';

const HUB_PATHS = ['/health', '/ws/blackjack'];

function routedToHub(pathname, env) {
  if (HUB_PATHS.includes(pathname) || pathname.startsWith('/api/blackjack/')) return true;
  return env.TEST_MODE === '1' && pathname.startsWith('/__test/');
}

function isTestPath(pathname) {
  return pathname.startsWith('/__test/');
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (!routedToHub(pathname, env)) {
      if (isTestPath(pathname)) return new Response('Not found', { status: 404 });
      return env.ASSETS.fetch(request);
    }
    return env.BLACKJACK_HUB.get(env.BLACKJACK_HUB.idFromName('blackjack')).fetch(request);
  },
};
