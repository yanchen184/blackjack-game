/**
 * /media/* 的影片：靜態資源不處理 Range，iOS Safari 播 mp4 需要 206 部分回應。
 */
const RANGE_PATTERN = /^bytes=(\d*)-(\d*)$/;

export function isMediaPath(pathname) {
  return pathname.startsWith('/media/');
}

/**
 * @param {string | null} header
 * @param {number} size
 * @returns {{ start: number, end: number } | 'invalid' | null} null 表示不處理 Range（回整檔）
 */
function parseRange(header, size) {
  const match = header ? RANGE_PATTERN.exec(header.trim()) : null;
  if (!match || (match[1] === '' && match[2] === '')) return null;
  if (match[1] === '') {
    const length = Math.min(Number(match[2]), size);
    return length > 0 ? { start: size - length, end: size - 1 } : 'invalid';
  }
  const start = Number(match[1]);
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  return start < size && start <= end ? { start, end } : 'invalid';
}

export async function serveMedia(request, env) {
  const asset = await env.ASSETS.fetch(request);
  const headers = new Headers(asset.headers);
  headers.set('Accept-Ranges', 'bytes');
  if (!asset.ok || request.method !== 'GET') {
    return new Response(asset.body, { status: asset.status, headers });
  }

  const body = await asset.arrayBuffer();
  const size = body.byteLength;
  const range = parseRange(request.headers.get('Range'), size);
  if (range === null) return new Response(body, { status: 200, headers });
  if (range === 'invalid') {
    headers.set('Content-Range', `bytes */${size}`);
    headers.delete('Content-Length');
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
  headers.set('Content-Length', String(range.end - range.start + 1));
  return new Response(body.slice(range.start, range.end + 1), { status: 206, headers });
}
