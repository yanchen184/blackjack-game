// 正式站同桌實測三個 P1 體驗：離開確認、結算倒數、同桌斷線標示。
// 用法：LIVE_ACCOUNTS_FILE=<帳號檔> OUT_DIR=<截圖資料夾> [SWAP=1] [BROWSER=chromium] node scripts/prod-p1.mjs
//   帳號檔：{ a: {name,email,password}, b: {...} }，只讀、不註冊。
//   a 開房、b 加入；預設 a 用 1440、b 用 390，SWAP=1 對調寬度。
//   截圖前把帳號名稱換成「玩家A」「玩家B」，檔名帶寬度，例如 1440-03-disconnected.png。
import { chromium, firefox, webkit } from 'playwright';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const LOBBY = process.env.LOBBY_URL ?? 'https://game.yanchen.app';
const GAME = process.env.GAME_URL ?? 'https://blackjack.yanchen.app';
const ENGINES = { chromium, firefox, webkit };
const BROWSER = process.env.BROWSER ?? 'chromium';
if (!ENGINES[BROWSER]) throw new Error(`未知瀏覽器：${BROWSER}`);
if (!process.env.LIVE_ACCOUNTS_FILE) throw new Error('需要 LIVE_ACCOUNTS_FILE');
if (!process.env.OUT_DIR) throw new Error('需要 OUT_DIR');
const outDir = path.resolve(process.env.OUT_DIR);
mkdirSync(outDir, { recursive: true });
const TIMEOUT = 30_000;

const saved = JSON.parse(readFileSync(process.env.LIVE_ACCOUNTS_FILE, 'utf8'));
const views = [
  { width: 1440, height: 900, isMobile: false },
  { width: 390, height: 844, isMobile: true },
];
if (process.env.SWAP === '1') views.reverse();
const players = ['a', 'b'].map((key, i) => {
  if (!saved[key]) throw new Error(`帳號檔缺 ${key}`);
  return { key, alias: `玩家${key.toUpperCase()}`, ...saved[key], view: views[i] };
});
const [A, B] = players;

const log = [];
const redact = (text) => players.reduce((s, p) => s.split(p.name).join(p.alias).split(p.email).join(`<${p.key}-email>`), String(text));
const note = (msg) => { log.push(redact(msg)); console.log(`✔ ${redact(msg)}`); };

async function shot(p, name) {
  const pairs = players.map((q) => [q.name, q.alias]);
  await p.page.evaluate((list) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      for (const [from, to] of list) if (n.nodeValue.includes(from)) n.nodeValue = n.nodeValue.split(from).join(to);
    }
  }, pairs);
  const file = path.join(outDir, `${p.view.width}-${name}.png`);
  await p.page.screenshot({ path: file, mask: [p.page.locator('input[name=email]')] });
  note(`截圖 ${path.basename(file)}`);
}

async function openGame(p) {
  p.page = await p.context.newPage();
  p.page.on('pageerror', (e) => log.push(redact(`${p.alias} pageerror: ${e.message}`)));
  await p.page.goto(GAME);
  const enter = p.page.getByRole('button', { name: `以大廳帳號「${p.name}」進入` });
  const sso = p.page.getByRole('button', { name: '用遊戲王大廳帳號登入' });
  await enter.or(sso).first().waitFor({ timeout: TIMEOUT });
  if (await sso.isVisible()) {
    await sso.click();
    await p.page.waitForURL(`${LOBBY}/login**`);
    const form = p.page.locator('#form-login');
    await form.locator('input[name=email]').fill(p.email);
    await form.locator('input[name=password]').fill(p.password);
    await form.locator('button[type=submit]').click();
    await p.page.waitForURL(`${GAME}/**`);
  }
  await enter.click({ timeout: TIMEOUT });
}

async function enterLobby(browser, p) {
  const mobile = BROWSER === 'firefox' ? {} : { isMobile: p.view.isMobile };
  p.context = await browser.newContext({ viewport: { width: p.view.width, height: p.view.height }, ...mobile, hasTouch: p.view.isMobile, locale: 'zh-TW' });
  await openGame(p);
  const connected = p.page.getByText('已連線');
  const leave = p.page.getByRole('button', { name: '← 離開' });
  await connected.or(leave).first().waitFor({ timeout: TIMEOUT });
  if (await leave.isVisible()) {
    await leave.click();
    const confirm = p.page.getByRole('button', { name: '確認離開' });
    if (await confirm.isVisible().catch(() => false)) await confirm.click();
  }
  await connected.waitFor({ timeout: TIMEOUT });
  note(`${p.alias}（${p.view.width}）進入 21 點大廳`);
}

const isMyTurn = (p) => p.page.getByRole('button', { name: '停牌' }).isVisible();
const isResult = (p) => p.page.getByRole('heading', { name: '本局結束！' }).isVisible();

async function waitFor(fn, what, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return;
    await A.page.waitForTimeout(250);
  }
  throw new Error(`${ms / 1000} 秒內沒有等到：${what}`);
}

async function bet(p) {
  await p.page.getByRole('button', { name: '下注 $10' }).click({ timeout: TIMEOUT });
}

const othersTurn = (p) => p.page.getByRole('heading', { name: /的回合$/ }).isVisible();

// 開局並下注，等到有人的回合；莊家先看牌成立直接結算時再開一局。
async function startRound(start) {
  let label = start;
  for (;;) {
    await A.page.getByRole('button', { name: label }).click({ timeout: TIMEOUT });
    await bet(A);
    await bet(B);
    await waitFor(async () => (await isMyTurn(A)) || (await othersTurn(A)) || (await isResult(A)), '有人的回合或結算');
    if (!(await isResult(A))) return;
    note('莊家先看牌成立，再開一局');
    label = '下一局';
  }
}

async function pressLeave(p, then) {
  await p.page.getByRole('button', { name: '← 離開' }).click();
  await p.page.waitForTimeout(800);
  await shot(p, '07-leave-pressed');
  const dialog = p.page.getByRole('alertdialog');
  if (await dialog.isVisible()) {
    note(`${p.alias} 離開確認框：${(await dialog.textContent()).trim()}`);
    await p.page.getByRole('button', { name: then }).click();
  } else {
    note(`${p.alias} 按離開後沒有確認框`);
  }
}

const browser = await ENGINES[BROWSER].launch();
let ok = false;
try {
  for (const p of players) await enterLobby(browser, p);
  await A.page.getByRole('button', { name: '+ 建立房間' }).click();
  const roomTitle = (await A.page.getByText(/^房間 \S/).first().textContent({ timeout: TIMEOUT })).trim();
  await B.page.getByRole('button', { name: '重新整理' }).click();
  await B.page.getByRole('listitem').filter({ hasText: `房主 ${A.name}` }).last().getByRole('button', { name: '加入' }).click({ timeout: TIMEOUT });
  await A.page.getByText(B.name).first().waitFor({ timeout: TIMEOUT });
  note(`同桌 ${roomTitle}`);

  // 斷線：B 關分頁 → A 看 B 的座位；輪到 B 時看「等待重連」；B 重開分頁 → 標示消失。
  await startRound('開始遊戲');
  await shot(A, '01-before-disconnect');
  await B.page.close();
  await A.page.waitForTimeout(2500);
  await shot(A, '02-other-disconnected');
  if (await isMyTurn(A)) {
    await A.page.getByRole('button', { name: '停牌' }).click();
    await waitFor(async () => !(await isMyTurn(A)), 'A 停牌後換人');
    await A.page.waitForTimeout(1500);
  }
  await shot(A, '03-awaiting-reconnect');
  await openGame(B);
  await B.page.getByRole('button', { name: '停牌' }).or(B.page.getByRole('heading', { name: '本局結束！' })).first().waitFor({ timeout: TIMEOUT });
  await A.page.waitForTimeout(1500);
  await shot(A, '04-reconnected');
  note(`B 重連後 A 畫面斷線標示數：${await A.page.getByTestId('reconnect-badge').count()}`);

  // 結算：B 停牌 → 派彩一出現兩邊各截一張、6 秒後再截一張，再量派彩停留多久。
  if (await isMyTurn(B)) await B.page.getByRole('button', { name: '停牌' }).click();
  // 莊家翻牌時標題就換成「本局結束！」，派彩要等 GAME_RESULT 才出現；以派彩出現的時間起算。
  const payouts = A.page.getByText('本局結果', { exact: true });
  await waitFor(() => payouts.isVisible(), 'A 看到派彩');
  const shownAt = Date.now();
  await shot(A, '05-result');
  await shot(B, '05-result');
  await A.page.waitForTimeout(Math.max(0, 6000 - (Date.now() - shownAt)));
  note(`派彩出現後 6 秒：A 的派彩仍在=${await payouts.isVisible()}`);
  await shot(A, '06-result-after-6s');
  await shot(B, '06-result-after-6s');
  await waitFor(async () => !(await payouts.isVisible()), '派彩消失', 40_000).catch(() => {});
  note(`派彩停留 ${((Date.now() - shownAt) / 1000).toFixed(1)} 秒後${(await payouts.isVisible()) ? '仍未' : ''}消失`);

  // 離開確認：新一局 A 按離開後留下；B 按離開並確認。
  await startRound((await isResult(A)) ? '下一局' : '開始遊戲');
  await pressLeave(A, '留下來');
  if (!(await isResult(B))) await pressLeave(B, '確認離開');
  for (const p of players) {
    const lobby = p.page.getByRole('button', { name: '+ 建立房間' });
    await waitFor(async () => (await lobby.isVisible()) || (await isResult(p)) || (await isMyTurn(p)), `${p.alias} 可離開`);
    if (await lobby.isVisible()) continue;
    if (await isMyTurn(p)) await p.page.getByRole('button', { name: '停牌' }).click();
    // 派彩出現前離開仍會判輸並跳確認框，等派彩出現再離開。
    await waitFor(() => p.page.getByText('本局結果', { exact: true }).isVisible(), `${p.alias} 派彩`);
    await p.page.getByRole('button', { name: '← 離開' }).click();
    await lobby.waitFor({ timeout: TIMEOUT });
  }
  ok = true;
} catch (error) {
  log.push(redact(String(error?.stack ?? error)));
  for (const p of players) if (p.page && !p.page.isClosed()) await shot(p, 'zz-failure').catch(() => {});
} finally {
  writeFileSync(path.join(outDir, `log-${views[0].width}.json`), JSON.stringify({ ok, browser: BROWSER, log }, null, 2));
  await browser.close();
}
console.log(JSON.stringify({ ok, outDir }, null, 2));
process.exit(ok ? 0 : 1);
