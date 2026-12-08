// 把 record.mjs 的錄影合成驗收片與宣傳片（1920x1080，左桌機、右手機，下方字幕條）。
// 用法：FFMPEG=<ffmpeg 路徑> node scripts/video/compose.mjs <錄影輸出目錄>
// 輸出：<目錄>/base.mp4（無字幕並排）、acceptance.mp4、promo.mp4、*.ass、cuts.json（宣傳片取用的時間段）
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const dir = path.resolve(process.argv[2] ?? '');
const ev = JSON.parse(readFileSync(path.join(dir, 'events.json'), 'utf8'));
if (!ev.ok) throw new Error('這次錄影沒有成功，不合成');

const W = 1920, H = 1080, FPS = 30;
const BG = '0x0b1220';
const SLOTS = {
  a: { x: 32, y: 64, w: 1408, h: 880 },
  b: { x: 1480, y: 64, w: 407, h: 880 },
};

const run = (args) => {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { cwd: dir, stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`ffmpeg 失敗：${args.join(' ')}`);
};

// 時間軸起點：兩人的第一個分頁都已開始錄影；終點：腳本記下的 tEnd。
const T0 = Math.max(...Object.values(ev.players).map((p) => p.pages[0].t));
const T1 = ev.tEnd;
const dur = (T1 - T0) / 1000;
const sec = (t) => (t - T0) / 1000;

// 每位玩家：大廳分頁錄到遊戲分頁開啟為止，接著遊戲分頁。
function playerChain(key, inputs) {
  const pages = ev.players[key].pages;
  const parts = pages.map((pg, i) => {
    const idx = inputs.push(pg.video) - 1;
    const from = Math.max(0, (T0 - pg.t) / 1000);
    const end = i + 1 < pages.length ? (pages[i + 1].t - pg.t) / 1000 : (T1 - pg.t) / 1000;
    return `[${idx}:v]fps=${FPS},trim=start=${from.toFixed(3)}:end=${end.toFixed(3)},setpts=PTS-STARTPTS[${key}${i}]`;
  });
  const s = SLOTS[key];
  const labels = pages.map((_, i) => `[${key}${i}]`).join('');
  parts.push(`${labels}concat=n=${pages.length}:v=1:a=0,scale=${s.w}:${s.h}:flags=lanczos,setsar=1[${key}]`);
  return parts;
}

const inputs = [];
const graph = [...playerChain('a', inputs), ...playerChain('b', inputs)];
graph.push(`color=c=${BG}:s=${W}x${H}:r=${FPS}:d=${dur.toFixed(3)}[bg]`);
graph.push(`[bg][a]overlay=${SLOTS.a.x}:${SLOTS.a.y}:shortest=1[t1]`);
graph.push(`[t1][b]overlay=${SLOTS.b.x}:${SLOTS.b.y}:shortest=1,format=yuv420p[out]`);
run([...inputs.flatMap((f) => ['-i', f]), '-filter_complex', graph.join(';'), '-map', '[out]',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-r', String(FPS), '-t', dur.toFixed(3), 'base.mp4']);

// ---- 字幕 ----
const ts = (s) => {
  const cs = Math.max(0, Math.round(s * 100));
  const h = Math.floor(cs / 360000), m = Math.floor(cs / 6000) % 60, x = Math.floor(cs / 100) % 60, c = cs % 100;
  return `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}.${String(c).padStart(2, '0')}`;
};
const assHeader = (styles) => `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${styles.join('\n')}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
const STYLES = [
  'Style: Cap,Microsoft JhengHei,50,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,2,0,2,40,40,46,1',
  'Style: Label,Microsoft JhengHei,30,&H00D1D5DB,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1',
  'Style: Title,Microsoft JhengHei,96,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1',
  'Style: Sub,Microsoft JhengHei,44,&H00FDE68A,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,0,0,0,1',
];
const line = (start, end, style, text, extra = '') =>
  `Dialogue: 0,${ts(start)},${ts(end)},${style},,0,0,0,,${extra}${text}`;
const labelLines = (end) => [
  line(0, end, 'Label', ev.players.a.label, `{\\pos(${SLOTS.a.x},18)}`),
  line(0, end, 'Label', ev.players.b.label, `{\\pos(${SLOTS.b.x},18)}`),
];

// 每句字幕顯示到下一句出現，最長 7 秒；結算字幕最長 4 秒（牌桌約 5 秒後自動回等待房）。
function captionLines(caps, end) {
  return caps.map((c, i) => {
    const next = i + 1 < caps.length ? caps[i + 1].s : end;
    return line(c.s, Math.min(next, c.s + (c.text.startsWith('結算') ? 4 : 7)), 'Cap', c.text);
  });
}

const caps = ev.captions.map((c) => ({ s: Math.max(0, sec(c.t)), text: c.text }));
writeFileSync(path.join(dir, 'acceptance.ass'), assHeader(STYLES) + [
  ...labelLines(dur),
  ...captionLines(caps, dur),
].join('\n') + '\n');
run(['-i', 'base.mp4', '-vf', 'subtitles=acceptance.ass', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24',
  '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', 'acceptance.mp4']);

// ---- 宣傳片：從 base 依事件挑段落，前後加標題卡 ----
const firstCap = (prefix) => caps.find((c) => c.text.startsWith(prefix));
const markAt = (player, name) => sec(ev.marks.find((m) => m.player === player && m.name === name).t);
const resultCap = firstCap('結算');
const segs = [
  { from: firstCap('兩位玩家').s + 0.5, to: firstCap('兩位玩家').s + 6.5, text: '桌機和手機同時登入遊戲大廳' },
  { from: firstCap('在大廳點').s, to: Math.min(firstCap('以大廳帳號').s + 1.5, firstCap('在大廳點').s + 9), text: '點 21 點卡片，免再註冊直接入座' },
  { from: firstCap('玩家 A 建立房間').s, to: firstCap('房主開始遊戲').s, text: '開房、加入，兩人同一桌' },
  { from: firstCap('房主開始遊戲').s, to: firstCap('輪到').s, text: '點籌碼下注' },
  { from: firstCap('輪到').s, to: resultCap.s, text: '要牌或停牌，莊家補到 17 點' },
  { from: resultCap.s, to: resultCap.s + 4, text: resultCap.text },
];
const TITLE = 3, OUTRO = 4;
let cursor = TITLE;
const promoCaps = [];
const trims = segs.map((g, i) => {
  promoCaps.push(line(cursor, cursor + (g.to - g.from), 'Cap', g.text));
  cursor += g.to - g.from;
  return `[0:v]trim=start=${g.from.toFixed(3)}:end=${g.to.toFixed(3)},setpts=PTS-STARTPTS[s${i}]`;
});
const promoDur = cursor + OUTRO;
writeFileSync(path.join(dir, 'cuts.json'), JSON.stringify(segs.map((g) => ({ ...g, len: +(g.to - g.from).toFixed(2) })), null, 2));
writeFileSync(path.join(dir, 'promo.ass'), assHeader(STYLES) + [
  line(0, TITLE, 'Title', '雙人 21 點', `{\\pos(${W / 2},470)\\fad(200,300)}`),
  line(0, TITLE, 'Sub', '桌機、手機同桌對戰　blackjack.yanchen.app', `{\\pos(${W / 2},590)\\fad(200,300)}`),
  ...labelLines(cursor).map((l) => l.replace(ts(0), ts(TITLE))),
  ...promoCaps,
  line(cursor, promoDur, 'Title', '現在就來一局', `{\\pos(${W / 2},470)\\fad(300,0)}`),
  line(cursor, promoDur, 'Sub', 'game.yanchen.app → 21 點', `{\\pos(${W / 2},590)\\fad(300,0)}`),
].join('\n') + '\n');
const concatIn = segs.map((_, i) => `[s${i}]`).join('');
run(['-i', 'base.mp4', '-filter_complex',
  [...trims, `${concatIn}concat=n=${segs.length}:v=1:a=0,tpad=start_duration=${TITLE}:stop_duration=${OUTRO}:color=${BG},subtitles=promo.ass,format=yuv420p[v]`].join(';'),
  '-map', '[v]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', '-an', 'promo.mp4']);

console.log(JSON.stringify({ acceptance: +dur.toFixed(1), promo: +promoDur.toFixed(1), cuts: segs.length }, null, 2));
