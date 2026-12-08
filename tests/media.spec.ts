import { expect, test } from '@playwright/test'
import { statSync } from 'node:fs'
import { HUB_PORT } from './support/hub'

const MEDIA_URL = `http://127.0.0.1:${HUB_PORT}/media/blackjack-promo.mp4`
const SIZE = statSync('public/media/blackjack-promo.mp4').size

test('影片支援 Range：回 206 與正確的 Content-Range', async () => {
  const res = await fetch(MEDIA_URL, { headers: { Range: 'bytes=0-1023' } })
  expect(res.status).toBe(206)
  expect(res.headers.get('content-range')).toBe(`bytes 0-1023/${SIZE}`)
  expect(res.headers.get('content-type')).toBe('video/mp4')
  expect((await res.arrayBuffer()).byteLength).toBe(1024)
})

test('影片支援 Range：開放結尾與尾段', async () => {
  const open = await fetch(MEDIA_URL, { headers: { Range: `bytes=${SIZE - 10}-` } })
  expect(open.status).toBe(206)
  expect(open.headers.get('content-range')).toBe(`bytes ${SIZE - 10}-${SIZE - 1}/${SIZE}`)
  expect((await open.arrayBuffer()).byteLength).toBe(10)

  const suffix = await fetch(MEDIA_URL, { headers: { Range: 'bytes=-500' } })
  expect(suffix.status).toBe(206)
  expect(suffix.headers.get('content-range')).toBe(`bytes ${SIZE - 500}-${SIZE - 1}/${SIZE}`)
})

test('影片超出範圍回 416，沒帶 Range 回 200 整檔', async () => {
  const bad = await fetch(MEDIA_URL, { headers: { Range: `bytes=${SIZE}-` } })
  expect(bad.status).toBe(416)
  expect(bad.headers.get('content-range')).toBe(`bytes */${SIZE}`)

  const full = await fetch(MEDIA_URL)
  expect(full.status).toBe(200)
  expect(full.headers.get('accept-ranges')).toBe('bytes')
  expect((await full.arrayBuffer()).byteLength).toBe(SIZE)
})
