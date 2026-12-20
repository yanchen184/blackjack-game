// 錄正式站驗收影片素材：兩個既有大廳帳號（桌機 1440、手機 390）從 game.yanchen.app 登入，
// 點 21 點卡片進遊戲、同桌玩完一局到結算，再離開牌桌。
// 用法：ACCOUNTS_FILE=<accounts.json> node scripts/video/record.mjs [輸出目錄]
// 輸出：<輸出目錄>/{a,b}/*.webm、events.json（各分頁開始時間與字幕事件，時間都是 Date.now()）
import { chromium } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LOBBY = process.env.LOBBY_URL ?? 'https://game.yanchen.app';
const GAME = process.env.GAME_URL ?? 'https://blackjack.yanchen.app';
const TIMEOUT = 30_000;
const accountsFile = process.env.ACCOUNTS_FILE;
if (!accountsFile) throw new Error('請設定 ACCOUNTS_FILE');
const accounts = JSON.parse(readFileSync(accountsFile, 'utf8'));

const outDir = path.resolve(process.argv[2] ?? path.join('artifacts', 'video', `run-${Date.now().toString(36).slice(-5)}`));
mkdirSync(outDir, { recursive: true });

const players = [
  { key: 'a', label: '玩家 A・桌機 1440', viewport: { width: 1440, height: 900 }, isMobile: false },
  { key: 'b', label: '玩家 B・手機 390', viewport: { width: 390, height: 844 }, isMobile: true },
].map((p) => ({ ...p, ...accounts[p.key], alias: `玩家 ${p.key.toUpperCase()}`, pages: [] }));

const events = { players: {}, captions: [], marks: [], result: [], errors: [] };
const caption = (text) => { events.captions.push({ t: Date.now(), text }); console.log(`▶ ${text}`); };
const mark = (p, name) => events.marks.push({ t: Date.now(), player: p.key, name });
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// 只在大廳網域遮蓋帳號欄位；遊戲分頁裡另外裝假游標。
const initScript = () => {
  const install = () => {
    if (!document.documentElement || document.getElementById('__rec-style')) return;
    const style = document.createElement('style');
    style.id = '__rec-style';
    style.textContent = `
      input[name=email], input[name=password], #account-email {
        color: transparent !important; caret-color: transparent !important; text-shadow: none !important;
        background-image: repeating-linear-gradient(45deg, #4b5563 0 8px, #6b7280 8px 16px) !important;
      }
      #__rec-cursor { position: fixed; left: 0; top: 0; width: 22px; height: 22px; margin: -11px 0 0 -11px;
        border-radius: 50%; background: rgba(239, 68, 68, .85); border: 3px solid #fff; box-shadow: 0 0 0 2px rgba(0,0,0,.35);
        z-index: 2147483647; pointer-events: none; transition: transform .6s cubic-bezier(.3,.7,.3,1); }
      #__rec-cursor.press { animation: __rec-press .45s ease-out; }
      @keyframes __rec-press { 0% { box-shadow: 0 0 0 0 rgba(239,68,68,.8); } 100% { box-shadow: 0 0 0 26px rgba(239,68,68,0); } }`;
    document.documentElement.appendChild(style);
    const cursor = document.createElement('div');
    cursor.id = '__rec-cursor';
    const [x, y] = window.__recPos ?? [innerWidth / 2, innerHeight * 0.6];
    cursor.style.transform = `translate(${x}px, ${y}px)`;
    document.documentElement.appendChild(cursor);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
  new MutationObserver(install).observe(document, { childList: true, subtree: true });
};

// 畫面上的大廳顯示名稱換成「玩家 A／B」，影片不露出帳號。
const aliasScript = (pairs) => {
  const swap = (node) => {
    let text = node.nodeValue;
    for (const [from, to] of pairs) text = text.split(from).join(to);
    if (text !== node.nodeValue) node.nodeValue = text;
  };
  const walk = (root) => {
    if (root.nodeType === Node.TEXT_NODE) return swap(root);
    const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = it.nextNode(); n; n = it.nextNode()) swap(n);
  };
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'characterData') swap(r.target);
      else r.addedNodes.forEach(walk);
    }
  }).observe(document, { childList: true, subtree: true, characterData: true });
};

async function moveTo(page, locator) {
  await locator.scrollIntoViewIfNeeded();
  await pause(250);
  const box = await locator.boundingBox();
  if (!box) throw new Error('找不到可點擊元素的位置');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.evaluate(([cx, cy]) => {
    window.__recPos = [cx, cy];
    const c = document.getElementById('__rec-cursor');
    if (c) c.style.transform = `translate(${cx}px, ${cy}px)`;
  }, [x, y]);
  await pause(700);
}

async function click(page, locator) {
  await moveTo(page, locator);
  await page.evaluate(() => {
    const c = document.getElementById('__rec-cursor');
    if (!c) return;
    c.classList.remove('press');
    void c.offsetWidth;
    c.classList.add('press');
  });
  await locator.click();
  await pause(500);
}

async function typeInto(page, locator, text) {
  await click(page, locator);
  await locator.pressSequentially(text, { delay: 45 });
}

async function openLobby(browser, p) {
  p.context = await browser.newContext({
    viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.isMobile, locale: 'zh-TW',
    deviceScaleFactor: 1, recordVideo: { dir: path.join(outDir, p.key), size: p.viewport },
  });
  await p.context.addInitScript(initScript);
  await p.context.addInitScript(aliasScript, players.map((q) => [q.name, q.alias]));
  p.context.on('page', (page) => {
    p.pages.push({ page, t: Date.now() });
    page.on('pageerror', (e) => events.errors.push(`${p.key} pageerror: ${e.message}`));
  });
  p.page = await p.context.newPage();
  await p.page.goto(`${LOBBY}/login`);
  await p.page.locator('#form-login').waitFor();
  mark(p, 'login-form');
}

async function signIn(p) {
  const form = p.page.locator('#form-login');
  await typeInto(p.page, form.locator('input[name=email]'), p.email);
  await typeInto(p.page, form.locator('input[name=password]'), p.password);
  await click(p.page, form.locator('button[type=submit]'));
  await p.page.waitForURL(`${LOBBY}/`, { timeout: TIMEOUT });
  await p.page.locator('article.card[data-id=blackjack]').waitFor({ timeout: TIMEOUT });
  mark(p, 'lobby-home');
}

async function openGame(p) {
  const card = p.page.locator('article.card[data-id=blackjack]');
  await moveTo(p.page, card);
  await pause(1200);
  const play = card.locator('a.btn-play');
  const [gamePage] = await Promise.all([p.context.waitForEvent('page'), click(p.page, play)]);
  p.page = gamePage;
  await gamePage.waitForURL(`${GAME}/**`, { timeout: TIMEOUT });
  const enter = gamePage.getByRole('button', { name: `以大廳帳號「${p.alias}」進入` });
  await enter.waitFor({ timeout: TIMEOUT });
  mark(p, 'game-login');
  await pause(1500);
  await click(gamePage, enter);
  await gamePage.getByText('已連線').waitFor({ timeout: TIMEOUT });
  mark(p, 'game-lobby');
}

async function handValue(page) {
  return page.locator('section[aria-label=座位] > div', { hasText: '(你)' }).evaluate((slot) => {
    const pill = [...slot.querySelectorAll('.rounded-full')].map((el) => el.textContent.trim()).find((t) => /^\d+/.test(t));
    return pill ? Number.parseInt(pill, 10) : null;
  });
}

async function playRound([a, b]) {
  caption('玩家 A 建立房間');
  await click(a.page, a.page.getByRole('button', { name: '+ 建立房間' }));
  const roomTitle = (await a.page.getByText(/^房間 /).first().textContent({ timeout: TIMEOUT })).trim();
  await pause(1500);

  caption('玩家 B 重新整理房間列表，加入同一桌');
  await click(b.page, b.page.getByRole('button', { name: '重新整理' }));
  const row = b.page.getByRole('listitem').filter({ hasText: `房主 ${a.alias}` }).last();
  await click(b.page, row.getByRole('button', { name: '加入' }));
  await b.page.getByText(roomTitle).first().waitFor({ timeout: TIMEOUT });
  await a.page.getByText(b.alias).first().waitFor({ timeout: TIMEOUT });
  await pause(2000);

  caption('房主開始遊戲');
  await click(a.page, a.page.getByRole('button', { name: '開始遊戲' }));
  for (const p of [a, b]) {
    const text = await p.page.getByText(/^餘額: \$/).textContent({ timeout: TIMEOUT });
    p.startBalance = Number(text.replace(/[^\d]/g, ''));
  }
  await pause(800);

  caption('雙方點籌碼加注，按下注');
  await Promise.all([a, b].map(async (p) => {
    await click(p.page, p.page.getByRole('button', { name: /^\$?10$/ }).first());
    await click(p.page, p.page.getByRole('button', { name: /^下注 \$/ }));
  }));
  await Promise.all([a, b].map((p) => p.page.getByText('選擇下注金額').waitFor({ state: 'hidden', timeout: TIMEOUT })));
  caption('雙方下注完成，發牌');
  await pause(3000);

  const deadline = Date.now() + 90_000;
  const pending = new Set([a, b]);
  let announcedDealer = false;
  while (pending.size) {
    if (Date.now() > deadline) throw new Error('90 秒內沒有結算');
    for (const p of [a, b]) {
      if (!pending.has(p)) continue;
      if (await p.page.getByRole('heading', { name: '本局結束！' }).isVisible()) {
        const line = (await p.page.getByText(new RegExp(`^${p.alias}: `)).first().textContent()).trim();
        p.result = line;
        mark(p, 'result');
        pending.delete(p);
        continue;
      }
      const stand = p.page.getByRole('button', { name: '停牌' });
      if (await stand.isVisible()) {
        const value = await handValue(p.page);
        const hit = value !== null && value <= 11;
        caption(`輪到${p.key === 'a' ? '玩家 A' : '玩家 B'}：${value ?? '?'} 點，${hit ? '要牌' : '停牌'}`);
        await pause(2000);
        await click(p.page, hit ? p.page.getByRole('button', { name: '要牌' }) : stand);
        mark(p, hit ? 'hit' : 'stand');
        await pause(2000);
        continue;
      }
      if (!announcedDealer && await p.page.getByText('莊家翻牌中…').isVisible()) {
        announcedDealer = true;
        caption('莊家翻開暗牌，補到 17 點以上');
      }
    }
    await pause(150);
  }
  events.result = [a, b].map((p) => ({ player: p.key, line: p.result }));
  caption(`結算：${events.result.map((r) => r.line).join('、')}`);
  await pause(5000);
}

const browser = await chromium.launch();
let ok = false;
try {
  events.t0 = Date.now();
  await Promise.all(players.map((p) => openLobby(browser, p)));
  await pause(800);
  caption('兩位玩家從遊戲王大廳登入（帳號欄已遮蓋）');
  await Promise.all(players.map((p) => signIn(p)));
  await pause(3000);
  caption('在大廳點 21 點卡片的「開始玩」');
  await Promise.all(players.map((p) => openGame(p)));
  caption('以大廳帳號進入 21 點牌桌大廳');
  await pause(3500);
  await playRound(players);
  caption('離開牌桌，回 21 點大廳');
  await Promise.all(players.map((p) => click(p.page, p.page.getByRole('button', { name: '← 離開' }))));
  await pause(3000);
  events.tEnd = Date.now();
  ok = events.errors.length === 0;
} catch (error) {
  events.errors.push(String(error?.stack ?? error));
  events.tEnd = Date.now();
} finally {
  for (const p of players) {
    await p.context?.close();
    events.players[p.key] = {
      label: p.label,
      viewport: p.viewport,
      pages: await Promise.all(p.pages.map(async ({ page, t }) => ({ t, video: path.relative(outDir, await page.video().path()) }))),
    };
  }
  events.ok = ok;
  writeFileSync(path.join(outDir, 'events.json'), JSON.stringify(events, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ ok, outDir, errors: events.errors }, null, 2));
process.exit(ok ? 0 : 1);
