import type { VideoFramePresenter } from '../compat/video-frame-presenter'
import { afterEach, expect, it, vi } from 'vitest'
import { CompatMediaAdapter } from '../compat/media-adapter'

const request = vi.hoisted(() => vi.fn())
vi.mock('../compat/client', () => ({
  CompatDecoderClient: class {
    request = request
    close() {}
  },
}))
vi.mock('../compat/audio-stretch', () => ({
  createAudioStretch: async () => ({ node: { connect: vi.fn() }, delay: 0 }),
  closeAudioStretch: vi.fn(),
}))

afterEach(() => {
  vi.unstubAllGlobals()
  request.mockReset()
})

async function open(hasAudio: boolean) {
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  vi.stubGlobal(
    'AudioContext',
    class {
      async close() {}
      async suspend() {}
      createGain() {
        return { connect: vi.fn(), gain: { value: 1 } }
      }
    },
  )
  const frames: Array<{ close: ReturnType<typeof vi.fn> }> = []
  request.mockImplementation(async ({ type }) => {
    if (type === 'open')
      return {
        type: 'ready',
        hasAudio,
        width: 1920,
        height: 1080,
        startTime: 0,
        duration: 60,
        audioTracks: [],
      }
    if (type === 'video') {
      const frame = { close: vi.fn() }
      frames.push(frame)
      return { type, frame, timestamp: frames.length / 24, duration: 1 / 24 }
    }
    if (type === 'audio') return { type, planes: [] }
    return { type: 'seeked' }
  })
  const presenter = {
    disconnect: vi.fn(),
    dispose: vi.fn(),
    resetQueue: vi.fn(),
    present: vi.fn(async (frame: VideoFrame) => frame.close()),
  }
  const adapter = new CompatMediaAdapter(presenter as unknown as VideoFramePresenter, async () => ({
    source: { kind: 'url', url: 'https://example.invalid/test' },
    assetBase: '/',
    release: vi.fn(),
  }))
  adapter.setSource({ id: 'movie', engine: 'compat', resourceId: 'movie' }, 1)
  await adapter.waitForPlayableData()
  request.mockClear()
  return { adapter, frames, presenter }
}

it.each([true, false])('暂停切速保留视频，完整跳转才释放旧帧，有音轨 %s', async (hasAudio) => {
  const { adapter, frames, presenter } = await open(hasAudio)
  adapter.setRate(2)
  await adapter.waitForPlayableData()
  expect(request.mock.calls.map(([r]) => r.type)).toEqual(hasAudio ? ['seek-audio', 'audio'] : [])
  expect(adapter.getSnapshot().paused).toBe(true)
  expect(presenter.present).toHaveBeenCalledOnce()
  expect(frames[1].close).not.toHaveBeenCalled()
  adapter.seek(20)
  await adapter.waitForPlayableData()
  expect(request).toHaveBeenCalledWith(expect.objectContaining({ type: 'seek', time: 20 }))
  expect(frames[1].close).toHaveBeenCalledOnce()
  adapter.destroy()
  for (const f of frames) expect(f.close).toHaveBeenCalledOnce()
})

it('切速未完成又跳转时，迟到的音频定位不能覆盖新位置', async () => {
  const { adapter } = await open(true)
  const pending = Promise.withResolvers<{ type: string }>()
  request.mockImplementationOnce(() => pending.promise)
  adapter.setRate(1.5)
  const old = adapter.waitForPlayableData()
  await vi.waitFor(() => expect(request).toHaveBeenCalledWith({ type: 'seek-audio', time: 0 }))
  adapter.seek(30)
  await adapter.waitForPlayableData()
  request.mockClear()
  pending.resolve({ type: 'seeked' })
  await old
  expect(request).not.toHaveBeenCalled()
  expect(adapter.getSnapshot()).toMatchObject({ currentTime: 30, rate: 1.5, seeking: false })
  adapter.destroy()
})
