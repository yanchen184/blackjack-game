// 正式站驗收：兩個新註冊的大廳帳號（桌機 1440、手機 390）進同一桌玩完一局再登出。
// 用法：node scripts/prod-accept.mjs direct|card
//   direct：從 blackjack.yanchen.app 按「用遊戲王大廳帳號登入」
//   card：從 game.yanchen.app 登入後點 21 點卡片
import { chromium } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const LOBBY = process.env.LOBBY_URL ?? 'https://game.yanchen.app';
const GAME = process.env.GAME_URL ?? 'https://blackjack.yanchen.app';
const MODE = process.argv[2] ?? 'direct';
if (!['direct', 'card'].includes(MODE)) throw new Error(`未知模式：${MODE}`);

const run = Date.now().toString(36).slice(-5);
const outDir = path.resolve('artifacts', 'prod', `${MODE}-${run}`);
mkdirSync(outDir, { recursive: true });
const TIMEOUT = 30_000;

// 大廳每個 IP 每小時只能註冊 10 個帳號，帳密存在 artifacts/prod/accounts.json（不進 git），之後的執行改用登入。
const ACCOUNTS_FILE = path.resolve('artifacts', 'prod', 'accounts.json');
const saved = existsSync(ACCOUNTS_FILE) ? JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8')) : null;
const players = [
  { key: 'a', label: 'desktop-1440', viewport: { width: 1440, height: 900 }, isMobile: false },
  { key: 'b', label: 'mobile-390', viewport: { width: 390, height: 844 }, isMobile: true },
].map((p) => ({
  ...p,
  existing: Boolean(saved?.[p.key]),
  ...(saved?.[p.key] ?? {
    name: `BJ驗收${p.key.toUpperCase()}-${run}`,
    email: `bj-prod-${run}-${p.key}@example.test`,
    password: randomBytes(12).toString('base64url'),
  }),
}));

const report = { mode: MODE, run, outDir, accounts: players.map(({ name, email }) => ({ name, email })), steps: [], errors: [] };
const step = (msg) => { report.steps.push(msg); console.log(`✔ ${msg}`); };

async function shot(p, name) {
  const file = path.join(outDir, `${p.label}-${name}.png`);
  const mask = [
    p.page.locator('input[name=email], input[name=name]'),
    ...players.flatMap((q) => [p.page.getByText(q.name), p.page.getByText(q.email)]),
  ];
  await p.page.screenshot({ path: file, fullPage: true, mask });
  return file;
}

async function signIn(p, page) {
  if (p.existing) {
    const form = page.locator('#form-login');
    await form.locator('input[name=email]').fill(p.email);
    await form.locator('input[name=password]').fill(p.password);
    await form.locator('button[type=submit]').click();
    return;
  }
  await page.locator('#tab-register').click();
  const form = page.locator('#form-register');
  await form.locator('input[name=name]').fill(p.name);
  await form.locator('input[name=email]').fill(p.email);
  await form.locator('input[name=password]').fill(p.password);
  await form.locator('button[type=submit]').click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: TIMEOUT });
  const all = existsSync(ACCOUNTS_FILE) ? JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8')) : {};
  writeFileSync(ACCOUNTS_FILE, JSON.stringify({ ...all, [p.key]: { name: p.name, email: p.email, password: p.password } }, null, 2));
}

async function enterGame(browser, p) {
  p.context = await browser.newContext({ viewport: p.viewport, isMobile: p.isMobile, hasTouch: p.isMobile, locale: 'zh-TW' });
  const lobbyPage = await p.context.newPage();
  lobbyPage.on('pageerror', (e) => report.errors.push(`${p.label} lobby pageerror: ${e.message}`));
  if (MODE === 'direct') {
    await lobbyPage.goto(GAME);
    await lobbyPage.getByRole('button', { name: '用遊戲王大廳帳號登入' }).click();
    await lobbyPage.waitForURL(`${LOBBY}/login**`);
    p.page = lobbyPage;
    await shot(p, '01-lobby-login');
    await signIn(p, lobbyPage);
    await lobbyPage.waitForURL(`${GAME}/**`);
  } else {
    await lobbyPage.goto(`${LOBBY}/login`);
    p.page = lobbyPage;
    await signIn(p, lobbyPage);
    await lobbyPage.waitForURL(`${LOBBY}/`);
    const card = lobbyPage.locator('article.card[data-id=blackjack]');
    await card.scrollIntoViewIfNeeded();
    await shot(p, '01-lobby-card');
    const [gamePage] = await Promise.all([
      p.context.waitForEvent('page'),
      card.locator('a.btn-play').click(),
    ]);
    p.page = gamePage;
    await gamePage.waitForURL(`${GAME}/**`);
  }
  p.page.on('pageerror', (e) => report.errors.push(`${p.label} game pageerror: ${e.message}`));
  const enter = p.page.getByRole('button', { name: `以大廳帳號「${p.name}」進入` });
  await enter.waitFor({ timeout: TIMEOUT });
  await shot(p, '02-game-login');
  await enter.click();
  const connected = p.page.getByText('已連線');
  const leave = p.page.getByRole('button', { name: '離開' });
  await connected.or(leave).first().waitFor({ timeout: TIMEOUT });
  // 前一次中斷的執行若留在房間裡，伺服器會把帳號直接帶回那一桌。
  if (await leave.isVisible()) await leave.click();
  await connected.waitFor({ timeout: TIMEOUT });
  await p.page.getByText(p.name).first().waitFor();
  await shot(p, '03-game-lobby');
  step(`${p.label} 以「${p.name}」進入 21 點（${MODE}）`);
}

async function playRound([a, b]) {
  await a.page.getByRole('button', { name: '+ 建立房間' }).click();
  const roomTitle = await a.page.getByText(/^房間 /).first().textContent({ timeout: TIMEOUT });
  step(`${a.label} 建立 ${roomTitle}`);

  await b.page.getByRole('button', { name: '重新整理' }).click();
  const row = b.page.getByRole('listitem').filter({ hasText: `房主 ${a.name}` }).last();
  await row.getByRole('button', { name: '加入' }).click({ timeout: TIMEOUT });
  await b.page.getByText(roomTitle.trim()).first().waitFor({ timeout: TIMEOUT });
  await a.page.getByText(b.name).first().waitFor({ timeout: TIMEOUT });
  step(`${b.label} 加入同一桌 ${roomTitle}，雙方看得到彼此`);

  await a.page.getByRole('button', { name: '開始遊戲' }).click();
  for (const p of [a, b]) {
    const balanceText = await p.page.getByText(/^餘額: \$/).textContent({ timeout: TIMEOUT });
    p.startBalance = Number(balanceText.replace(/[^\d]/g, ''));
    await shot(p, '04-betting');
    await p.page.getByRole('button', { name: '下注 $10' }).click();
  }
  step(`開局餘額 ${a.label}=$${a.startBalance}、${b.label}=$${b.startBalance}，各下注 $10`);

  // 結算畫面只停留 5 秒（worker/hub.js settleRound），看到就立刻截圖、讀結果。
  const deadline = Date.now() + 90_000;
  const pending = new Set([a, b]);
  while (pending.size) {
    if (Date.now() > deadline) throw new Error('90 秒內沒有結算');
    for (const p of [...pending]) {
      if (await p.page.getByRole('heading', { name: '本局結束！' }).isVisible()) {
        const line = (await p.page.getByText(new RegExp(`^${p.name}: `)).first().textContent()).trim();
        const amount = line.match(/\(([+-]?)\$(-?\d+)\)$/);
        const payout = amount ? Number(amount[1] + amount[2]) : 0;
        const expected = `$${(p.startBalance + payout).toLocaleString('en-US')}`;
        await p.page.locator('header').getByText(expected, { exact: true }).waitFor({ timeout: 3000 });
        await shot(p, '06-result');
        p.result = { line, payout, startBalance: p.startBalance, balance: expected };
        step(`${p.label} 結算「${line}」，餘額 $${p.startBalance} → ${expected}`);
        pending.delete(p);
        continue;
      }
      const stand = p.page.getByRole('button', { name: '停牌' });
      if (await stand.isVisible()) {
        await shot(p, '05-my-turn');
        await stand.click();
      }
    }
    await a.page.waitForTimeout(300);
  }
}

async function logout(p) {
  await p.page.getByRole('button', { name: '← 離開' }).click();
  const before = await p.context.request.get(`${LOBBY}/api/session`).then((r) => r.json());
  if (before.user?.name !== p.name) throw new Error(`${p.label} 登出前大廳 session 不是本人：${JSON.stringify(before.user)}`);
  await p.page.getByRole('button', { name: '登出' }).click();
  await p.page.getByRole('button', { name: '用遊戲王大廳帳號登入' }).waitFor({ timeout: TIMEOUT });
  const after = await p.context.request.get(`${LOBBY}/api/session`).then((r) => r.json());
  if (after.user) throw new Error(`${p.label} 登出後大廳 session 仍有使用者`);
  await shot(p, '07-logout');
  step(`${p.label} 登出，大廳 /api/session user=null`);
}

const browser = await chromium.launch();
let ok = false;
try {
  for (const p of players) await enterGame(browser, p);
  await playRound(players);
  for (const p of players) await logout(p);
  ok = report.errors.length === 0;
} catch (error) {
  report.errors.push(String(error?.stack ?? error));
  for (const p of players) if (p.page) await shot(p, 'zz-failure').catch(() => {});
} finally {
  report.ok = ok;
  report.results = players.map((p) => ({ label: p.label, name: p.name, ...p.result }));
  writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ ok, outDir, errors: report.errors }, null, 2));
process.exit(ok ? 0 : 1);
