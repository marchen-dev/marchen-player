import type { VideoSample } from 'mediabunny'
import { expect, it, vi } from 'vitest'
import { VideoReader } from '../compat/video-reader'
import { observeVideoDecoder } from '../decode-rate'

function frame(timestamp: number) {
  return { timestamp, close: vi.fn() } as unknown as VideoSample
}

const current = () => true

function decoderFailure() {
  const errors = new WeakSet<object>()
  const error = new DOMException('视频解码失败', 'EncodingError')
  const callback = vi.fn()
  class FakeDecoder {
    constructor(init: VideoDecoderInit) {
      init.error(error)
    }
  }
  const Decoder = observeVideoDecoder(
    FakeDecoder as unknown as typeof VideoDecoder,
    vi.fn(),
    errors,
  )
  expect(new Decoder({ error: callback, output: vi.fn() })).toBeInstanceOf(FakeDecoder)
  expect(callback).toHaveBeenCalledWith(error)
  return { errors, error }
}

it('首帧解码失败后从跳转位置软解，后续跳转继续使用软解', async () => {
  const { errors, error } = decoderFailure()
  const enable = vi.fn()
  const samples = vi.fn(async function* (time = 0) {
    if (!enable.mock.calls.length) throw error
    yield frame(time - 0.01)
  })
  const reader = new VideoReader({ samples }, errors, enable)
  reader.seek(30)
  expect((await reader.next(current))?.timestamp).toBe(29.99)
  await reader.reset()
  reader.seek(60)
  expect((await reader.next(current))?.timestamp).toBe(59.99)
  expect(samples.mock.calls).toEqual([[30], [30], [60]])
  expect(enable).toHaveBeenCalledOnce()
})

it('播放中失败时释放重复帧，软解再次失败直接向上传递', async () => {
  const { errors, error } = decoderFailure()
  const duplicate = frame(5)
  const enable = vi.fn()
  const samples = vi.fn(async function* () {
    if (!enable.mock.calls.length) {
      yield frame(5)
      throw error
    }
    yield duplicate
    yield frame(5.04)
    throw error
  })
  const reader = new VideoReader({ samples }, errors, enable)
  reader.seek(4)
  expect((await reader.next(current))?.timestamp).toBe(5)
  expect((await reader.next(current))?.timestamp).toBe(5.04)
  expect(duplicate.close).toHaveBeenCalledOnce()
  expect(samples).toHaveBeenLastCalledWith(5)
  await expect(reader.next(current)).rejects.toBe(error)
  expect(enable).toHaveBeenCalledOnce()
})

it('同名的外部错误、非 HEVC 和过期的请求不触发软解', async () => {
  const { errors, error } = decoderFailure()
  const enable = vi.fn()
  const other = new DOMException(error.message, error.name)
  const sink = {
    async *samples() {
      yield await Promise.reject(error)
    },
  }
  const external = new VideoReader(
    {
      async *samples() {
        yield await Promise.reject(other)
      },
    },
    errors,
    enable,
  )
  external.seek(0)
  await expect(external.next(current)).rejects.toBe(other)
  const unsupported = new VideoReader(sink, errors)
  unsupported.seek(0)
  await expect(unsupported.next(current)).rejects.toBe(error)
  const stale = new VideoReader(sink, errors, enable)
  stale.seek(0)
  expect(await stale.next(() => false)).toBeUndefined()
  expect(enable).not.toHaveBeenCalled()
})
