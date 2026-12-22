import { expect, it, vi } from 'vitest'
import { PreviewSession } from '../preview/session'

const { send, release, terminate } = vi.hoisted(() => ({
  send: vi.fn(),
  release: vi.fn(),
  terminate: vi.fn(),
}))
vi.mock('../compat/client', () => ({
  CompatDecoderClient: class {
    request = send
    close = terminate
  },
}))
vi.mock('../../player-runtime/platform/media-resource', () => ({
  openPlaybackResource: async () => ({ compat: () => ({ release }), close: () => {} }),
}))
vi.mock('../frame-tools', () => ({
  captureMediaFrame: vi.fn(),
  renderThumbnail: async (frame: string) => frame,
}))

it('滑动时复用预览会话和同一关键帧，过期的回退取帧不能阻塞下一次悬停，空闲时归还租约', async () => {
  vi.useFakeTimers()
  const file = new File(['video'], 'preview.mp4')
  const session = new PreviewSession(
    { kind: 'web-file', file, hash: 'session-test', name: file.name, size: file.size },
    0,
  )
  const signal = new AbortController().signal
  const started = Promise.withResolvers<void>()
  send.mockImplementation(({ type, cachedTime, time }) => {
    if (type === 'open') return { type: 'ready', duration: 40, videoCodec: 'avc' }
    if (type === 'keyframe' && time === 3.5) throw new Error('关键帧无法解码')
    if (type === 'keyframe')
      return { type: 'video', timestamp: 0, frame: cachedTime === 0 ? null : 'key' }
    if (type === 'video') {
      started.resolve()
      return new Promise((_, reject) =>
        terminate.mockImplementationOnce(() => reject(new DOMException('closed', 'AbortError'))),
      )
    }
    return { type: 'seeked' }
  })
  try {
    expect(await session.request(2, signal)).toBe('key')
    expect(await session.request(3, signal)).toBe('key')
    expect(send.mock.calls.map(([cmd]) => cmd.type)).toEqual(['open', 'keyframe', 'keyframe'])
    expect(send.mock.calls[2][0].cachedTime).toBe(0)
    const obsolete = session.request(3.5, signal).catch((error) => error.name)
    await started.promise
    const latest = session.request(4, signal)
    expect(await obsolete).toBe('AbortError')
    await vi.advanceTimersByTimeAsync(61)
    expect(await latest).toBe('key')
    expect(release).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30000)
    expect(release).toHaveBeenCalledTimes(2)
    session.close()
    expect(terminate).toHaveBeenCalledTimes(2)
  } finally {
    session.close()
    vi.useRealTimers()
  }
})
