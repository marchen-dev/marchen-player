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
