import { expect, it, vi } from 'vitest'
import { PreviewSession } from '../media/preview-session'

const { open, send, close } = vi.hoisted(() => ({ open: vi.fn(), send: vi.fn(), close: vi.fn() }))
vi.mock('../media/frame-tools', () => ({
  openFrameSource: open,
  thumbnail: send,
  captureMediaFrame: vi.fn(),
}))
it('滑动时复用 SDK 媒体，取消过期取帧，空闲时归还租约', async () => {
  vi.useFakeTimers()
  const file = new File(['video'], 'preview.mp4')
  const session = new PreviewSession(
    { kind: 'web-file', file, hash: 'session-test', name: file.name, size: file.size },
    0,
  )
  const signal = new AbortController().signal
  const started = Promise.withResolvers<void>()

  open.mockResolvedValue({ close })
  send.mockImplementation((_, { signal, time }, mode) => {
    expect(mode).toBe('keyframe')
    if (time !== 3.5) return 'key'
    started.resolve()
    return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)))
  })
  try {
    expect(await session.request(2, signal)).toBe('key')
    expect(await session.request(3, signal)).toBe('key')
    const obsolete = session.request(3.5, signal).catch((error) => error.name)
    await started.promise
    const latest = session.request(4, signal)
    expect(await obsolete).toBe('AbortError')
    expect(await latest).toBe('key')
    expect(open).toHaveBeenCalledTimes(1)
    expect(close).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30000)
    expect(close).toHaveBeenCalledTimes(1)
  } finally {
    session.close()
    vi.useRealTimers()
  }
})

it('播放中使用现有媒体视图，取消预览不关闭正片', async () => {
  vi.clearAllMocks()
  const file = new File(['x'], 'view.mp4')
  const view = { getThumbnail: vi.fn() } as unknown as import('@marchen-dev/player').MediaView
  const session = new PreviewSession(
    { kind: 'web-file', file, hash: 'shared-view', name: file.name, size: file.size },
    0,
    () => view,
  )
  send.mockResolvedValueOnce('shared')
  expect(await session.request(1, new AbortController().signal)).toBe('shared')
  session.close()
  expect(send).toHaveBeenCalledWith(view, expect.objectContaining({ time: 1 }), 'keyframe')
  expect(open).not.toHaveBeenCalled()
  expect(close).not.toHaveBeenCalled()
})

function remotePreview(hash: string) {
  const view = {} as import('@marchen-dev/player').MediaView
  return new PreviewSession(
    {
      kind: 'sample',
      name: 'test.mp4',
      sampleId: hash,
      hash,
      url: 'https://example.com/test.mp4',
      size: 100,
    },
    0,
    () => view,
  )
}

it('快速扫过未缓存区域只取最后一帧，回到已取过的位置立即返回', async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  const session = remotePreview('hover-burst')
  const signal = new AbortController().signal
  send.mockResolvedValue('image')
  try {
    const skipped = session.request(5, signal).catch((e) => e.name)
    await vi.advanceTimersByTimeAsync(80)
    const last = session.request(10, signal)
    expect(await skipped).toBe('AbortError')
    await vi.advanceTimersByTimeAsync(99)
    expect(send).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await last).toBe('image')
    expect(await session.request(10, signal)).toBe('image')
    expect(send).toHaveBeenCalledTimes(1)
  } finally {
    session.close()
    vi.useRealTimers()
  }
})

it('已缓冲区域保留快完成的解码，慢请求到期中止，过期结果不回显', async () => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  const session = remotePreview('hover-decoder')
  const signal = new AbortController().signal
  const first = Promise.withResolvers<string>()
  send
    .mockImplementationOnce(() => first.promise)
    .mockImplementationOnce(
      (_, { signal }) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))),
    )
    .mockResolvedValueOnce('latest')
  try {
    const old = session.request(1, signal, true).catch((e) => e.name)
    const slow = session.request(2, signal, true).catch((e) => e.name)
    expect(await old).toBe('AbortError')
    first.resolve('old')
    await vi.advanceTimersByTimeAsync(66)
    expect(send).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(send).toHaveBeenCalledTimes(2)
    expect(send.mock.calls[0][1].signal.aborted).toBe(false)
    const latest = session.request(3, signal, true)
    expect(await slow).toBe('AbortError')
    await vi.advanceTimersByTimeAsync(149)
    expect(send.mock.calls[1][1].signal.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(send.mock.calls[1][1].signal.aborted).toBe(true)
    expect(await latest).toBe('latest')
  } finally {
    session.close()
    vi.useRealTimers()
  }
})
