import { describe, expect, it } from 'vitest'
import { bufferedAheadRatio } from '../src/controls/timeline-scrubber-math'

describe('进度条前向缓存', () => {
  const ranges = [
    [430, 550],
    [900, 1020],
  ] as const
  it('从 15:00 回退到 7:24 后只显示当前位置到 9:10 的连续缓存', () => {
    expect(bufferedAheadRatio(ranges, 444, 1425)).toBeCloseTo(106 / 1425)
    expect(bufferedAheadRatio(ranges, 900, 1425)).toBeCloseTo(120 / 1425)
  })
  it('目标位置没有缓存时不显示其他区间', () => {
    expect(bufferedAheadRatio(ranges, 550, 1425)).toBe(0)
    expect(bufferedAheadRatio(ranges, 700, 1425)).toBe(0)
    expect(bufferedAheadRatio(undefined, 0, 1425)).toBe(0)
  })
  it('不超出片尾，未知时长时隐藏', () => {
    expect(bufferedAheadRatio(ranges, 950, 1000)).toBeCloseTo(0.05)
    expect(bufferedAheadRatio(ranges, 950, 0)).toBe(0)
  })
})
