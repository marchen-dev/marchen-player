import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ArtworkCache } from './library-artwork'
import { createApplicationProtocol } from './media-protocol'

const src = 'https://image.tmdb.org/t/p/w1280/test.jpg'
const poster = 'https://assets.anixplayer.net/image/poster/medium/1234-abc.jpg'
const url = (source = src) => new URL(`marchen://artwork/?src=${encodeURIComponent(source)}`)
const sample = 'RIFF0000WEBPpayload'
const image = () => new Response(sample, { headers: { 'content-type': 'image/webp' } })
let root: string
const fetcher = vi.fn<typeof fetch>()
const report = vi.fn()
const create = (budget?: number) => new ArtworkCache(root, fetcher, report, budget)
async function file() {
  const files = await readdir(root, { recursive: true })
  return join(
    root,
    files.find((name) => name.length > 60)!,
  )
}
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'marchen-artwork-'))
  fetcher.mockReset().mockImplementation(async () => image())
  report.mockClear()
})
afterEach(async () => {
  vi.useRealTimers()
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
})

describe('影视库图片磁盘缓存', () => {
  it('只允许固定 CDN、尺寸和文件名', async () => {
    const cache = create()
    for (const input of [
      'http://image.tmdb.org/t/p/w500/test.jpg',
      `${src}?query=1`,
      src.replace('w1280', 'original'),
      src.replace('image.tmdb.org', 'example.org'),
      poster.replace('.net', '.net.example'),
      poster.replace('medium', '..'),
    ]) {
      expect((await cache.handle(url(input))).status).toBe(404)
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('合并请求并跨实例离线读取，使用真实响应格式', async () => {
    const cache = create()
    const results = await Promise.all([cache.handle(url()), cache.handle(url())])
    for (const result of results) expect(await result.text()).toBe(sample)
    expect(fetcher).toHaveBeenCalledWith(
      src,
      expect.objectContaining({ credentials: 'omit', redirect: 'error' }),
    )
    fetcher.mockRejectedValue(new Error('offline'))
    const fresh = create()
    expect(await fresh.has(src)).toBe(true)
    const handle = createApplicationProtocol(root, (u) => fresh.handle(u))
    const response = await handle(new Request(url(), { headers: { Origin: 'marchen://app' } }))
    expect(response.headers.get('access-control-allow-origin')).toBe('marchen://app')
    expect(response.headers.get('content-type')).toBe('image/webp')
    expect(await response.text()).toBe(sample)
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(
      (await handle(new Request(url(), { headers: { Origin: 'https://invalid.example' } }))).status,
    ).toBe(403)
    expect(await fresh.size()).toBeGreaterThan(0)
    await fresh.clear()
    expect(await fresh.size()).toBe(0)
    expect(await fresh.has(src)).toBe(false)
  })
  it('拒绝非图片与无长度头的超大响应', async () => {
    fetcher
      .mockResolvedValueOnce(new Response('html'))
      .mockResolvedValueOnce(new Response('error', { headers: { 'content-type': 'image/jpeg' } }))
      .mockResolvedValueOnce(
        new Response(new Uint8Array(5 * 1024 * 1024 + 1), {
          headers: { 'content-type': 'image/jpeg' },
        }),
      )
    const cache = create()
    for (let n = 0; n < 3; n++) expect((await cache.handle(url())).status).toBe(404)
    expect(await cache.size()).toBe(0)
  })
  it('校验失败重新下载，尺寸变化按新地址缓存', async () => {
    const cache = create()
    await cache.handle(url())
    await writeFile(await file(), Buffer.alloc(80))
    expect(await (await cache.handle(url())).text()).toBe(sample)
    await cache.handle(url(src.replace('w1280', 'w300')))
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
  it('过期海报离线时沿用旧图，联网后更新', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    const cache = create()
    await cache.handle(url(poster))
    vi.setSystemTime(Date.now() + 31 * 86400000)
    fetcher.mockRejectedValueOnce(new Error('offline'))
    expect(await (await cache.handle(url(poster))).text()).toBe(sample)
    await cache.handle(url(poster))
    await cache.handle(url(poster))
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
  it('超限淘汰最早使用的图片', async () => {
    const cache = create(100)
    await cache.handle(url())
    await utimes(await file(), 1, 1)
    await cache.handle(url(poster))
    expect(await cache.size()).toBeLessThan(80)
    expect(await cache.has(src)).toBe(false)
    expect(await cache.has(poster)).toBe(true)
  })
  it('清理取消下载与排队任务，不会重新写回', async () => {
    const { promise, resolve } = Promise.withResolvers<Response>()
    fetcher.mockImplementation(() => promise)
    const cache = create()
    const jobs = Array.from({ length: 7 }, (_, i) =>
      cache.handle(url(src.replace('test', String(i)))),
    )
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(4))
    const clear = cache.clear()
    resolve(image())
    await Promise.all([clear, ...jobs])
    expect(fetcher).toHaveBeenCalledTimes(4)
    expect(await cache.size()).toBe(0)
  })
  it('写入失败时仍返回在线图片', async () => {
    await rm(root, { recursive: true })
    await writeFile(root, 'occupied')
    expect(await (await create().handle(url())).text()).toBe(sample)
    expect(report).toHaveBeenCalled()
  })
})
