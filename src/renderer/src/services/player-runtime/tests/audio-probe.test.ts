import { expect, it, vi } from 'vitest'
import { MediaSourceOwner } from '../../media/source-owner'
import { probeNativeAudioFallback } from '../audio-probe'

const tracks = [1, 2].map((id) => ({
  id,
  label: '',
  codec: 'aac',
  channels: 2,
  language: 'und',
  default: id === 1,
}))

it('远程探测挂起时限时释放自己的读取租约，不关闭播放来源', async () => {
  vi.useFakeTimers()
  const release = vi.fn()
  const cancelled = vi.fn()
  const owner = new MediaSourceOwner({
    kind: 'electron',
    remote: true,
    release,
    source: {
      size: 1024,
      read: async (_, __, signal) =>
        new Promise<Uint8Array>((_, reject) => {
          signal?.addEventListener('abort', () => {
            cancelled()
            reject(signal.reason)
          })
        }),
    },
  })
  const playback = owner.acquire()
  try {
    const result = probeNativeAudioFallback(owner, tracks, 1, true)
    await vi.advanceTimersByTimeAsync(160)
    expect(await result).toBeUndefined()
    expect(cancelled).toHaveBeenCalled()
    expect(playback.signal.aborted).toBe(false)
    expect(release).not.toHaveBeenCalled()
  } finally {
    playback.release()
    vi.useRealTimers()
  }
  expect(release).toHaveBeenCalledOnce()
})
