/** 以 `node -r` 載入 Game Hub 前執行：替換登入驗證與洗牌，並擋下所有非本機的 fetch。 */
const Module = require('node:module')
const path = require('node:path')

const load = Module._load
Module._load = function (request, ...rest) {
  if (request !== 'firebase-admin') return load.call(this, request, ...rest)
  return {
    initializeApp() {},
    auth: () => ({
      async verifyIdToken(token) {
        if (!token.startsWith('test-')) throw new Error('invalid token')
        const uid = token.split('.')[0]
        return { uid, name: uid, email: `${uid}@example.test` }
      },
    }),
  }
}

const realFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) throw new Error(`blocked non-local fetch: ${url}`)
  return realFetch(url, options)
}

const deck = require(path.join(process.cwd(), 'games/blackjack/deck.js'))
const ranks = (process.env.BLACKJACK_TEST_CARDS ?? '').split(' ').filter(Boolean)
if (ranks.length > 0) {
  deck.shuffleDeck = (cards) => {
    const rest = [...cards]
    const top = ranks.map((rank) => rest.splice(rest.findIndex((card) => card.rank === rank), 1)[0])
    return [...rest, ...top.reverse()]
  }
}
