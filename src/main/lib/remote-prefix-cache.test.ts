import type { RemoteRangeSource } from '@marchen-dev/shared/media/remote'
import { describe, expect, it, vi } from 'vitest'
import { cacheRemotePrefix, REMOTE_PREFIX_SIZE, RemotePrefixBudget } from './remote-prefix-cache'

function fixture(size = 32) {
  const data = new Uint8Array(size).map((_, i) => i % 251)
  const source: RemoteRangeSource = {
    size,
    name: 'a.mkv',
    url: 'https://example.com/a',
    read: vi.fn(async (s, e) => data.slice(s, e)),
    stream: vi.fn(
      async (s, e) =>
        new ReadableStream({
          start(c) {
            c.enqueue(data.slice(s, e))
            c.close()
          },
        }),
    ),
    close: vi.fn(),
  }
  return { source, data, controller: new AbortController() }
}
const consume = async (stream: ReadableStream<Uint8Array<ArrayBuffer>>) =>
  new Uint8Array(await new Response(stream).arrayBuffer())

describe('远程租约识别前缀缓存', () => {
  it('完整识别后多个消费者复用前缀，返回相同字节', async () => {
    const f = fixture()
    const cached = cacheRemotePrefix(f.source, f.controller.signal)
    expect(await consume(await cached.stream(0, 32))).toEqual(f.data)
    await Promise.all(
      [0, 4, 20].map(async (s) => {
        expect(await consume(await cached.stream(s, 32))).toEqual(f.data.slice(s))
      }),
    )
    expect(f.source.stream).toHaveBeenCalledTimes(1)
    cached.close()
  })
  it('跨边界只拉取未缓存后缀，取消命中流不伤害其他消费者', async () => {
    const f = fixture(REMOTE_PREFIX_SIZE + 16)
    const cached = cacheRemotePrefix(f.source, f.controller.signal)
    await consume(await cached.stream(0, REMOTE_PREFIX_SIZE))
    await (await cached.stream(0, 8)).cancel()
    const start = REMOTE_PREFIX_SIZE - 4
    expect(await consume(await cached.stream(start, f.source.size))).toEqual(f.data.slice(start))
    expect(f.source.stream).toHaveBeenLastCalledWith(
      REMOTE_PREFIX_SIZE,
      f.source.size,
      expect.any(AbortSignal),
    )
    cached.close()
  })
  it('预算包括未读完的填充，取消或租约撤销归还预算', async () => {
    const budget = new RemotePrefixBudget(32)
    const a = fixture()
    const b = fixture()
    const first = cacheRemotePrefix(a.source, a.controller.signal, budget)
    const second = cacheRemotePrefix(b.source, b.controller.signal, budget)
    const pending = await first.stream(0, 32)
    await consume(await second.stream(0, 32))
    await consume(await second.stream(0, 32))
    expect(b.source.stream).toHaveBeenCalledTimes(2)
    await pending.cancel()
    await consume(await second.stream(0, 32))
    await consume(await second.stream(0, 32))
    expect(b.source.stream).toHaveBeenCalledTimes(3)
    b.controller.abort()
    await consume(await first.stream(0, 32))
    await consume(await first.stream(0, 32))
    expect(a.source.stream).toHaveBeenCalledTimes(2)
    first.close()
  })
  it('短读不能发布缓存，释放预算后允许重试', async () => {
    const f = fixture()
    const original = f.source.stream
    f.source.stream = vi
      .fn()
      .mockResolvedValueOnce(
        new ReadableStream({
          start(c) {
            c.enqueue(new Uint8Array(3))
            c.close()
          },
        }),
      )
      .mockImplementation(original)
    const cached = cacheRemotePrefix(f.source, f.controller.signal, new RemotePrefixBudget(32))
    await expect(consume(await cached.stream(0, 32))).rejects.toThrow('不完整')
    await consume(await cached.stream(0, 32))
    await consume(await cached.stream(0, 32))
    expect(f.source.stream).toHaveBeenCalledTimes(2)
    f.controller.abort()
    await expect(cached.stream(0, 32)).rejects.toThrow()
  })
})

describe('后台指纹与播放共享前缀', () => {
  function delayed(size = 32) {
    const f = fixture(size)
    let body!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>
    const upstream = new ReadableStream<Uint8Array<ArrayBuffer>>({
      start(c) {
        body = c
      },
    })
    vi.mocked(f.source.stream).mockResolvedValueOnce(upstream)
    const cached = cacheRemotePrefix(f.source, f.controller.signal)
    return { ...f, cached, body }
  }

  it('首个播放块不等完整前缀；取消另一消费者后仍能校验并复用', async () => {
    const { source, cached, body, data } = delayed()
    const hash = cached.fingerprint()
    expect(cached.fingerprint()).toBe(hash)
    const reader = (await cached.stream(0, 32)).getReader()
    const other = (await cached.stream(4, 12)).getReader()
    const pending = other.read()
    body.enqueue(data.slice(0, 4))
    expect((await reader.read()).value).toEqual(data.slice(0, 4))
    await other.cancel()
    expect((await pending).done).toBe(true)
    body.enqueue(data.slice(4))
    body.close()
    expect(await hash).toBe('b4ffcb23737cec315a4a4d1aa2a620ce')
    expect((await reader.read()).value).toEqual(data.slice(4))
    expect((await reader.read()).done).toBe(true)
    expect(await consume(await cached.stream(0, 32))).toEqual(data)
    expect(source.stream).toHaveBeenCalledOnce()
    cached.close()
  })
  it('指纹短读时播放从断点接续，不重新请求已消费数据', async () => {
    const { source, cached, body, data } = delayed()
    const hash = cached.fingerprint()
    const reader = (await cached.stream(0, 32)).getReader()
    body.enqueue(data.slice(0, 8))
    expect((await reader.read()).value).toEqual(data.slice(0, 8))
    const next = reader.read()
    body.close()
    expect(await hash).toBeUndefined()
    expect((await next).value).toEqual(data.slice(8))
    expect(source.stream).toHaveBeenLastCalledWith(8, 32, expect.any(AbortSignal))
    cached.close()
  })
  it('远处索引不等待片头；租约撤销会唤醒等待读取', async () => {
    const { cached, body, data, controller } = delayed(512 * 1024)
    const hash = cached.fingerprint()
    const tail = data.length - 8
    expect(await consume(await cached.stream(tail, data.length))).toEqual(data.slice(tail))
    const pending = (await cached.stream(0, 8)).getReader().read()
    controller.abort()
    body.close()
    await expect(pending).rejects.toThrow()
    expect(await hash).toBeUndefined()
    cached.close()
  })
  it('无预算时优先保留播放器读取，不额外下载指纹', async () => {
    const { source, controller, data } = fixture()
    const cached = cacheRemotePrefix(source, controller.signal, new RemotePrefixBudget(0))
    expect(await cached.fingerprint()).toBeUndefined()
    expect(source.stream).not.toHaveBeenCalled()
    expect(await consume(await cached.stream(0, 32))).toEqual(data)
    cached.close()
  })
})

it('独立跳转建连期间，片头播放仍能唤醒预读，关闭后立刻回收预算', async () => {
  const f = fixture(512 * 1024)
  const budget = new RemotePrefixBudget(f.data.length)
  let body!: ReadableStreamDefaultController<Uint8Array<ArrayBuffer>>
  let resume!: () => void
  vi.mocked(f.source.stream)
    .mockResolvedValueOnce(
      new ReadableStream({
        start(c) {
          body = c
        },
      }),
    )
    .mockImplementationOnce(
      async () =>
        new Promise((done) => {
          resume = () =>
            done(
              new ReadableStream({
                start(c) {
                  c.close()
                },
              }),
            )
        }),
    )
  const cache = cacheRemotePrefix(f.source, f.controller.signal, budget)
  const hash = cache.fingerprint()
  const tail = cache.stream(f.data.length - 2, f.data.length)
  body.enqueue(f.data.slice(0, 4))
  const head = cache.stream(0, 8)
  body.enqueue(f.data.slice(4))
  body.close()
  expect(await consume(await head)).toEqual(f.data.slice(0, 8))
  resume()
  await (await tail).cancel()
  expect(await hash).toHaveLength(32)
  cache.close()
  expect(budget.reserve(f.data.length)).toBeDefined()
})
