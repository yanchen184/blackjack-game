// 正式站驗收：兩個大廳帳號（桌機 1440、手機 390）先各自單人打一局，再同桌打一局，最後登出。
// 用法：node scripts/prod-accept.mjs direct|card
//   direct：從 blackjack.yanchen.app 按「用遊戲王大廳帳號登入」
//   card：從 game.yanchen.app 登入後點 21 點卡片
// 環境變數：
//   BROWSER=chromium|firefox|webkit（預設 chromium）
//   LIVE_ACCOUNTS_FILE=<帳號檔>：{ a: {name,email,password}, b: {...} }，只讀；沒設時用 artifacts/prod/accounts.json，兩者都沒有才註冊
import { chromium, firefox, webkit } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const LOBBY = process.env.LOBBY_URL ?? 'https://game.yanchen.app';
const GAME = process.env.GAME_URL ?? 'https://blackjack.yanchen.app';
const MODE = process.argv[2] ?? 'direct';
if (!['direct', 'card'].includes(MODE)) throw new Error(`未知模式：${MODE}`);
const ENGINES = { chromium, firefox, webkit };
const BROWSER = process.env.BROWSER ?? 'chromium';
if (!ENGINES[BROWSER]) throw new Error(`未知瀏覽器：${BROWSER}`);

const run = Date.now().toString(36).slice(-5);
const outDir = path.resolve('artifacts', 'prod', `${MODE}-${BROWSER}-${run}`);
mkdirSync(outDir, { recursive: true });
const TIMEOUT = 30_000;

// 大廳每個 IP 每小時只能註冊 10 個帳號：優先用 LIVE_ACCOUNTS_FILE 的既有帳號，其次 artifacts/prod/accounts.json（不進 git）。
const LIVE_FILE = process.env.LIVE_ACCOUNTS_FILE;
const ACCOUNTS_FILE = path.resolve('artifacts', 'prod', 'accounts.json');
const sourceFile = LIVE_FILE ?? (existsSync(ACCOUNTS_FILE) ? ACCOUNTS_FILE : null);
const saved = sourceFile ? JSON.parse(readFileSync(sourceFile, 'utf8')) : null;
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

// report 只記標籤與數字，不記帳號名稱與 email。
const report = { mode: MODE, browser: BROWSER, run, outDir, steps: [], errors: [], console: [], failedRequests: [] };
const redact = (text) => players.reduce((s, p) => s.split(p.name).join(`<${p.key}>`).split(p.email).join(`<${p.key}-email>`), String(text));
const step = (msg) => { report.steps.push(redact(msg)); console.log(`✔ ${redact(msg)}`); };

async function shot(p, name) {
  const file = path.join(outDir, `${p.label}-${name}.png`);
  const mask = [
    p.page.locator('input[name=email], input[name=name]'),
    ...players.flatMap((q) => [p.page.getByText(q.name), p.page.getByText(q.email)]),
  ];
  await p.page.screenshot({ path: file, fullPage: true, mask });
  return file;
}

function watch(p, page, where) {
  page.on('pageerror', (e) => report.errors.push(redact(`${p.label} ${where} pageerror: ${e.message}`)));
  page.on('console', (m) => {
    if (m.type() === 'error') report.console.push(redact(`${p.label} ${where}: ${m.text()}`));
  });
  page.on('requestfailed', (r) => {
    const reason = r.failure()?.errorText ?? '';
    // 換頁、關分頁時被中止的請求不算失敗。
    if (/abort|cancel|NS_BINDING_ABORTED/i.test(reason)) return;
    report.failedRequests.push(`${p.label} ${where} ${r.method()} ${r.url()} ${reason}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) report.failedRequests.push(`${p.label} ${where} ${r.request().method()} ${r.url()} ${r.status()}`);
  });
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
  // Firefox 不支援 isMobile，只開觸控。
  const mobile = BROWSER === 'firefox' ? {} : { isMobile: p.isMobile };
  p.context = await browser.newContext({ viewport: p.viewport, ...mobile, hasTouch: p.isMobile, locale: 'zh-TW' });
  const lobbyPage = await p.context.newPage();
  watch(p, lobbyPage, 'lobby');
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
    watch(p, gamePage, 'game');
    await gamePage.waitForURL(`${GAME}/**`);
  }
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
  const rootChildren = await p.page.locator('#root > *').count();
  if (rootChildren === 0) throw new Error(`${p.label} 白屏：#root 沒有內容`);
  await shot(p, '03-game-lobby');
  step(`${p.label} 以「${p.name}」進入 21 點（${MODE}）`);
}

// 第一位開房，其他人加入；全部下注 $10，輪到就停牌，等到每個人都看到結算。
async function playRound(table, tag) {
  const [host, ...guests] = table;
  await host.page.getByRole('button', { name: '+ 建立房間' }).click();
  const roomTitle = (await host.page.getByText(/^房間 \S/).first().textContent({ timeout: TIMEOUT })).trim();
  step(`[${tag}] ${host.label} 建立 ${roomTitle}`);

  for (const g of guests) {
    await g.page.getByRole('button', { name: '重新整理' }).click();
    const row = g.page.getByRole('listitem').filter({ hasText: `房主 ${host.name}` }).last();
    await row.getByRole('button', { name: '加入' }).click({ timeout: TIMEOUT });
    await g.page.getByText(roomTitle).first().waitFor({ timeout: TIMEOUT });
    await host.page.getByText(g.name).first().waitFor({ timeout: TIMEOUT });
    step(`[${tag}] ${g.label} 加入同一桌 ${roomTitle}，雙方看得到彼此`);
  }

  await host.page.getByRole('button', { name: '開始遊戲' }).click();
  for (const p of table) {
    const balanceText = await p.page.getByText(/^餘額: \$/).textContent({ timeout: TIMEOUT });
    p.startBalance = Number(balanceText.replace(/[^\d]/g, ''));
    await shot(p, `${tag}-04-betting`);
    await p.page.getByRole('button', { name: '下注 $10' }).click();
  }
  step(`[${tag}] 開局餘額 ${table.map((p) => `${p.label}=$${p.startBalance}`).join('、')}，各下注 $10`);

  // 結算畫面停留 8 秒（worker/hub.js 的 RESULT_HOLD_MS），看到就立刻截圖、讀結果。
  const deadline = Date.now() + 90_000;
  const pending = new Set(table);
  while (pending.size) {
    if (Date.now() > deadline) throw new Error(`[${tag}] 90 秒內沒有結算`);
    for (const p of [...pending]) {
      if (await p.page.getByRole('heading', { name: '本局結束！' }).isVisible()) {
        const line = (await p.page.getByText(new RegExp(`^${p.name}: `)).first().textContent()).trim();
        const amount = line.match(/\(([+-]?)\$(-?\d+)\)$/);
        const payout = amount ? Number(amount[1] + amount[2]) : 0;
        const expected = `$${(p.startBalance + payout).toLocaleString('en-US')}`;
        await p.page.locator('header').getByText(expected, { exact: true }).waitFor({ timeout: 3000 });
        await shot(p, `${tag}-06-result`);
        p.results = [...(p.results ?? []), { tag, line: redact(line), payout, startBalance: p.startBalance, balance: expected }];
        step(`[${tag}] ${p.label} 結算「${line}」，餘額 $${p.startBalance} → ${expected}`);
        pending.delete(p);
        continue;
      }
      const stand = p.page.getByRole('button', { name: '停牌' });
      if (await stand.isVisible()) {
        await shot(p, `${tag}-05-my-turn`);
        await stand.click();
      }
    }
    await table[0].page.waitForTimeout(300);
  }
}

async function leaveRoom(p) {
  await p.page.getByRole('button', { name: '← 離開' }).click();
  await p.page.getByRole('button', { name: '+ 建立房間' }).waitFor({ timeout: TIMEOUT });
}

async function logout(p) {
  const before = await p.context.request.get(`${LOBBY}/api/session`).then((r) => r.json());
  if (before.user?.name !== p.name) throw new Error(`${p.label} 登出前大廳 session 不是本人`);
  await p.page.getByRole('button', { name: '登出' }).click();
  await p.page.getByRole('button', { name: '用遊戲王大廳帳號登入' }).waitFor({ timeout: TIMEOUT });
  const after = await p.context.request.get(`${LOBBY}/api/session`).then((r) => r.json());
  if (after.user) throw new Error(`${p.label} 登出後大廳 session 仍有使用者`);
  await shot(p, '07-logout');
  step(`${p.label} 登出，大廳 /api/session user=null`);
}

const browser = await ENGINES[BROWSER].launch();
let ok = false;
try {
  for (const p of players) await enterGame(browser, p);
  for (const p of players) {
    await playRound([p], `solo-${p.key}`);
    await leaveRoom(p);
  }
  await playRound(players, 'duo');
  for (const p of players) await leaveRoom(p);
  for (const p of players) await logout(p);
  ok = report.errors.length === 0;
} catch (error) {
  report.errors.push(redact(String(error?.stack ?? error)));
  for (const p of players) if (p.page) await shot(p, 'zz-failure').catch(() => {});
} finally {
  report.ok = ok;
  report.results = players.map((p) => ({ label: p.label, rounds: p.results ?? [] }));
  writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ ok, outDir, errors: report.errors, console: report.console.length, failedRequests: report.failedRequests.length }, null, 2));
process.exit(ok ? 0 : 1);
