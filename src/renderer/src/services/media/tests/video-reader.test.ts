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

it('高倍速在一次请求内追到覆盖媒体时间的帧，释放过期帧', async () => {
  const frames = [0, 1, 2, 3].map((i) => frame(i / 30))
  const reader = new VideoReader(
    {
      async *samples() {
        yield* frames
      },
    },
    new WeakSet(),
  )
  reader.seek(0)
  const result = await reader.readFrame(current, 0.08)
  expect(result.sample).toBe(frames[2])
  expect(result.dropped).toBe(2)
  expect(frames[0].close).toHaveBeenCalledOnce()
  expect(frames[1].close).toHaveBeenCalledOnce()
  expect(frames[2].close).not.toHaveBeenCalled()
  expect((await reader.readFrame(current, 10)).sample).toBe(frames[3])
})

it('首帧不跳过，单次追帧至多丢弃五帧', async () => {
  const frames = Array.from({ length: 10 }, (_, i) => frame(i / 30))
  const reader = new VideoReader(
    {
      async *samples() {
        yield* frames
      },
    },
    new WeakSet(),
  )
  reader.seek(0)
  expect((await reader.readFrame(current)).sample).toBe(frames[0])
  const result = await reader.readFrame(current, 10)
  expect(result.dropped).toBe(5)
  expect(result.sample).toBe(frames[6])
})

it('追帧中断时释放尚未交给调用方的帧', async () => {
  const first = frame(0)
  const error = new Error('读取失败')
  const reader = new VideoReader(
    {
      async *samples() {
        yield first
        throw error
      },
    },
    new WeakSet(),
  )
  reader.seek(0)
  await expect(reader.readFrame(current, 1)).rejects.toBe(error)
  expect(first.close).toHaveBeenCalledOnce()
})

it('单次解码已经很慢时优先交付画面，不继续积累五帧等待', async () => {
  const now = vi.spyOn(performance, 'now').mockReturnValue(0)
  const frames = [frame(0), frame(1)]
  try {
    const reader = new VideoReader(
      {
        async *samples() {
          now.mockReturnValue(50)
          yield* frames
        },
      },
      new WeakSet(),
    )
    reader.seek(0)
    const result = await reader.readFrame(current, 10)
    expect(result.sample).toBe(frames[0])
    expect(result.dropped).toBe(0)
    expect(await reader.next(current)).toBe(frames[1])
  } finally {
    now.mockRestore()
  }
})
