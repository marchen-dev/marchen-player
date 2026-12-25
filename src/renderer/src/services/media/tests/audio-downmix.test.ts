import type { DownmixLayout } from '../compat/audio-downmix'
import { AudioSample } from 'mediabunny'
import { describe, expect, it } from 'vitest'
import { audioBlocks } from '../compat/audio-blocks'
import { createStereoDownmix, identifyLayout } from '../compat/audio-downmix'

const layouts: DownmixLayout[] = [3, 5, 7, 8]
const pcm = (values: number[]) => values.map((value) => Float32Array.of(value))

describe('按音轨布局识别混缩路径', () => {
  it('trueHD 识别标准 7.1，忽略宽声场、损坏的同步字和声道数不符的音轨', () => {
    const header = Uint8Array.of(64, 181, 152, 232, 248, 114, 111, 186, 0, 23, 128, 79)
    expect(identifyLayout('truehd', 8, header)).toBe(8)
    expect(identifyLayout('truehd', 5, header)).toBeUndefined()
    header[11] = 0x2F
    expect(identifyLayout('truehd', 8, header)).toBeUndefined()
    header[11] = 0x4F
    header[4] = 0
    expect(identifyLayout('truehd', 8, header)).toBeUndefined()
  })
  it('相同声道数的 AC-3 2.1 和 3.0 不混淆', () => {
    const header = Uint8Array.of(11, 119, 0, 0, 0, 64, 0x60)
    expect(identifyLayout('ac3', 3, header)).toBe(3)
    header[6] = 0x43
    expect(identifyLayout('ac3', 3, header)).toBeUndefined()
    header[6] = 0xE0
    expect(identifyLayout('ac3', 5, header)).toBe(5)
    header[6] = 0xE1
    expect(identifyLayout('ac3', 5, header)).toBeUndefined()
  })
  it('aAC 仅使用明确的通道配置，未知布局不猜测', () => {
    expect(identifyLayout('aac', 8, Uint8Array.of(17, 224))).toBe(8)
    expect(identifyLayout('aac', 7, Uint8Array.of(17, 128))).toBeUndefined()
    for (const codec of ['truehd', 'ac3', 'eac3', 'dts', 'aac', 'opus', 'other'])
      expect(identifyLayout(codec, 8, new Uint8Array())).toBeUndefined()
  })
})

describe('兼容内核立体声输出', () => {
  it('混缩按采样帧统计超阈值次数，同一帧左右同时超限只计一次', () => {
    const stats = { limitedFrames: 0 }
    const mix = createStereoDownmix(3, stats)
    mix([Float32Array.of(1, 0, 0), Float32Array.of(1, 1, 0), Float32Array.of(0, 0, 0)], 48000)
    expect(stats.limitedFrames).toBe(2)
    mix(pcm([0, 0, 0]), 48000)
    expect(stats.limitedFrames).toBe(0)
  })
  it.each(layouts)('%i 声道中置等量送到左右，左右和环绕不串音，忽略 LFE', (layout) => {
    const directions = {
      3: 'LRC',
      5: 'LRCLR',
      7: 'LRC-CLR',
      8: 'LRC-LRLR',
    }
    for (let i = 0; i < layout; i++) {
      const [l, r] = createStereoDownmix(layout)(
        pcm(Array.from({ length: layout }, (_, j) => Number(i === j))),
        48000,
      )
      const direction = directions[layout][i]
      expect(l[0] > 0).toBe(direction === 'L' || direction === 'C')
      expect(r[0] > 0).toBe(direction === 'R' || direction === 'C')
      if (direction === 'C') expect(l[0]).toBe(r[0])
    }
  })
  it.each(layouts)('%i 声道同时满幅及异常输入均保留峰值余量', (layout) => {
    const input = Array.from({ length: layout }, () =>
      Float32Array.of(0, 1, -1, NaN, Infinity, -Infinity, 5, 0),
    )
    for (const plane of createStereoDownmix(layout)(input, 48000)) {
      expect(Array.from(plane)).toEqual(
        Array.from(Float32Array.of(0, 0.55, -0.55, 0, 0, 0, 0.55, 0)),
      )
    }
  })
  it.each(layouts)('%i 声道正常电平保留前置原音量、中置按 -3 dB 混入', (layout) => {
    const mix = createStereoDownmix(layout)
    const input = Array.from({ length: layout }, () => Float32Array.of(0, 0))
    input[0][0] = 0.25
    input[1][0] = -0.125
    input[2][1] = 0.2
    const [left, right] = mix(input, 48000)
    expect(left[0]).toBe(0.25)
    expect(right[0]).toBe(-0.125)
    expect(left[1]).toBeCloseTo(0.2 * Math.SQRT1_2, 6)
    expect(right[1]).toBe(left[1])
  })
  it.each([44100, 48000, 96000])(
    '单侧峰值联动限幅，跨块保持并平滑恢复，切轨重置 (%i Hz)',
    (rate) => {
      const mix = createStereoDownmix(3)
      const [l, r] = mix(pcm([1, 0.2, 0]), rate)
      expect(l[0]).toBeCloseTo(0.55)
      expect(r[0]).toBeCloseTo(0.11)
      const input = [0.2, 0.2, 0].map((x) => new Float32Array(rate).fill(x))
      const [out] = mix(input, rate)
      expect(out[Math.round(rate * 0.02) - 1]).toBe(r[0])
      expect(out[Math.round(rate * 0.1) - 1]).toBeCloseTo(0.2 - 0.09 / Math.E, 6)
      expect(out[rate - 1]).toBeCloseTo(0.2, 5)
      expect(createStereoDownmix(3)(pcm([0.2, 0, 0]), rate)[0][0]).toBeCloseTo(0.2)
    },
  )
  it('其他布局及实际解码声道数不符时原样交给 Web Audio', () => {
    for (const count of [1, 2, 4, 6, 9]) {
      const input = pcm(Array.from<number>({ length: count }).fill(0.2))
      expect(createStereoDownmix(8)(input, 48000)).toBe(input)
      expect(identifyLayout('flac', count, new Uint8Array())).toBeUndefined()
    }
    const unknown = pcm([1, 2, 3])
    expect(createStereoDownmix()(unknown, 48000)).toBe(unknown)
  })
  it('重建音频流时重新淡入，连续 TrueHD 块不重复衰减，保留时间戳和帧数', async () => {
    async function* input() {
      for (let i = 0; i < 25; i++) {
        const data = new Float32Array(8 * 40)
        data.fill(1, 80, 120)
        yield new AudioSample({
          data,
          format: 'f32-planar',
          numberOfChannels: 8,
          sampleRate: 48000,
          timestamp: (i * 40) / 48000,
        })
      }
    }
    for (let run = 0; run < 2; run++) {
      const [first, last] = await Array.fromAsync(audioBlocks(input(), true, 8))
      expect(first.planes).toHaveLength(2)
      expect(first.planes[0]).toHaveLength(960)
      expect(first.planes[0][0]).toBe(0)
      expect(first.planes[0][100]).toBeGreaterThan(0)
      expect(first.planes[0][100]).toBeLessThan(first.planes[0][240])
      expect(last.planes[0][0]).toBe(first.planes[0][240])
      expect(last.timestamp).toBeCloseTo(0.02)
      expect(last.planes[0]).toHaveLength(40)
      expect(last.duration).toBeCloseTo(40 / 48000)
    }
  })
})
