import { describe, expect, it } from 'vitest'
import { mergeBufferedRanges } from '../buffered-ranges'

describe('远程缓冲区间', () => {
  it('原生缓冲停止增长后仍显示暂停期间的预读', () => {
    const native = [
      [0, 33.946],
      [900.005, 950.515],
    ] as const
    expect(mergeBufferedRanges(native, [[900, 1020]])).toEqual([
      [0, 33.946],
      [900, 1020],
    ])
    expect(native[1][1]).toBe(950.515)
  })
  it('空原生区间不会遮住缓存，缺少索引时保留浏览器数据', () => {
    expect(mergeBufferedRanges([], [[891, 1011]])).toEqual([[891, 1011]])
    expect(mergeBufferedRanges([[891, 903]])).toEqual([[891, 903]])
    expect(mergeBufferedRanges(undefined, [[0, 8]])).toEqual([[0, 8]])
  })
  it('合并重叠与相邻区间，保留跳转造成的缺口', () => {
    expect(
      mergeBufferedRanges(
        [
          [2, 6],
          [10, 11],
        ],
        [
          [0, 2],
          [4, 5],
          [5, 9],
          [12, 12],
          [13, Infinity],
        ],
      ),
    ).toEqual([
      [0, 9],
      [10, 11],
    ])
  })
})
