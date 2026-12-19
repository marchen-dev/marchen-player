import { AudioSample } from 'mediabunny'
import { expect, it, vi } from 'vitest'
import { audioBlocks } from '../compat/audio-blocks'

function frame(index: number, channels = 2, sampleRate = 48000) {
  return new AudioSample({
    data: Float32Array.from({ length: channels * 40 }, (_, i) => (i < 40 ? 0.25 : -0.25)),
    format: 'f32-planar',
    numberOfChannels: channels,
    sampleRate,
    timestamp: (index * 40) / sampleRate,
  })
}

async function collect(samples: AudioSample[], trueHd = true) {
  const blocks: {
    planes: Float32Array[]
    duration: number
    timestamp: number
    sampleRate: number
  }[] = []
  for await (const block of audioBlocks(
    (async function* () {
      yield* samples
    })(),
    trueHd,
  ))
    blocks.push(block)
  return blocks
}

it('将连续 24 帧 TrueHD 合成 20 ms，保留双声道及末尾不足一块的采样', async () => {
  const samples = Array.from({ length: 25 }, (_, i) => frame(i))
  const closed = samples.map((sample) => vi.spyOn(sample, 'close'))
  const blocks = await collect(samples)
  expect(blocks.map((b) => b.planes[0].length)).toEqual([960, 40])
  expect(blocks[0].duration).toBe(0.02)
  expect(blocks[1].timestamp).toBe(0.02)
  expect(blocks[0].planes[0].every((v) => v === 0.25)).toBe(true)
  expect(blocks[0].planes[1].every((v) => v === -0.25)).toBe(true)
  for (const close of closed) expect(close).toHaveBeenCalledOnce()
})

it('时间跳变、声道或采样率变化分开输出', async () => {
  const blocks = await collect([frame(0), frame(5), frame(6, 1), frame(14, 1, 96000)])
  expect(blocks.map((b) => b.planes.length)).toEqual([2, 2, 1, 1])
  expect(blocks[1].timestamp).toBe(200 / 48000)
  expect(blocks[3].sampleRate).toBe(96000)
})

it('切轨取消时释放已读到的下一块采样', async () => {
  const next = frame(8)
  const close = vi.spyOn(next, 'close')
  const blocks = audioBlocks(
    (async function* () {
      yield frame(0)
      yield next
    })(),
    true,
  )
  await blocks.next()
  await blocks.return()
  expect(close).toHaveBeenCalledOnce()
})

it('其他音轨仍逐帧输出', async () => {
  expect(await collect([frame(0), frame(1)], false)).toHaveLength(2)
})
