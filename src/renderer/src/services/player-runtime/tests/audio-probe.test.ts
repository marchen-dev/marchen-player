import { expect, it, vi } from 'vitest'
import { MediaSourceOwner } from '../../media/source-owner'
import { AudioProbe, probeNativeAudioFallback, requireAudioData } from '../audio-probe'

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

it('手动切换必须有数据包，空轨和无法确认的轨道使用不同错误码', () => {
  expect(() => requireAudioData('empty')).toThrow(
    expect.objectContaining({ code: 'playback.empty_audio' }),
  )
  expect(() => requireAudioData('unknown')).toThrow(
    expect.objectContaining({ code: 'playback.unverified_audio' }),
  )
  expect(() => requireAudioData('present')).not.toThrow()
})

it('探测异常不缓存为空轨，下次操作仍可以重试', async () => {
  const read = vi.fn(async () => {
    throw new Error('短读')
  })
  const probe = new AudioProbe({ size: 1024, read }, false)
  expect(await probe.check(1)).toBe('unknown')
  const before = read.mock.calls.length
  expect(before).toBeGreaterThan(0)
  expect(await probe.check(1)).toBe('unknown')
  expect(read.mock.calls.length).toBeGreaterThan(before)
  expect(probe.timestamp(1)).toBeUndefined()
})
