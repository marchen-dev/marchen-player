import { afterEach, expect, it, vi } from 'vitest'
import { openRangeSource } from '../range-source'

afterEach(() => vi.unstubAllGlobals())
it('只读取原有 Range 响应，进度与收到字节一致', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(null, { headers: { 'Content-Length': '4', ETag: '"test"' } }),
    )
    .mockResolvedValueOnce(
      new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array([1, 2]))
            c.enqueue(new Uint8Array([3, 4]))
            c.close()
          },
        }),
        { status: 206, headers: { 'Content-Range': 'bytes 0-3/4', ETag: '"test"' } },
      ),
    )
  vi.stubGlobal('fetch', fetcher)
  const progress = vi.fn()
  const source = await openRangeSource('marchen://media/test', undefined, progress)
  expect(await source.read(0, 4)).toEqual(new Uint8Array([1, 2, 3, 4]))
  expect(progress.mock.calls).toEqual([
    [0, 4],
    [2, 4],
    [4, 4],
  ])
  expect(fetcher).toHaveBeenCalledTimes(2)
})

it('不可变地址的分段请求不带 If-Match，避免跨域预检；内容被替换仍会被 ETag 发现', async () => {
  const head = () => new Response(null, { headers: { 'Content-Length': '4', ETag: '"v1"' } })
  const part = (etag: string) =>
    new Response(new Uint8Array([1, 2, 3, 4]), {
      status: 206,
      headers: { 'Content-Range': 'bytes 0-3/4', ETag: etag },
    })
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(head())
    .mockResolvedValueOnce(part('"v1"'))
    .mockResolvedValueOnce(part('"v2"'))
  vi.stubGlobal('fetch', fetcher)
  const source = await openRangeSource('https://cdn.example.com/a.mp4', undefined, undefined, {
    conditional: false,
  })
  expect(await source.read(0, 4)).toEqual(new Uint8Array([1, 2, 3, 4]))
  expect(fetcher.mock.calls[1]![1].headers).toEqual({ Range: 'bytes=0-3' })
  await expect(source.read(0, 4)).rejects.toThrow()
})

it.each([
  [412, 'source_changed', false],
  [403, 'network', false],
  [503, 'network', true],
  [416, 'range', false],
  [200, 'range', false],
] as const)('保留范围读取失败状态 %i 和重试策略', async (status, code, retryable) => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { headers: { 'Content-Length': '4', ETag: '"v1"' } }),
      )
      .mockResolvedValueOnce(new Response(null, { status })),
  )
  const source = await openRangeSource('marchen://media/test')
  await expect(source.read(0, 4)).rejects.toMatchObject({
    code,
    details: { httpStatus: status, retryable },
  })
})

it('主进程已重试的 503 不再触发 SDK 二次重试', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { headers: { 'Content-Length': '4', ETag: '"v1"' } }),
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 503, headers: { 'X-Marchen-Retry-Exhausted': '1' } }),
      ),
  )
  const source = await openRangeSource('marchen://media/test')
  await expect(source.read(0, 4)).rejects.toMatchObject({
    code: 'network',
    details: { httpStatus: 503, retryable: false },
  })
})
