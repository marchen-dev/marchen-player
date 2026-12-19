import { describe, expect, it } from 'vitest'
import { convertDandanplayComments, DanmakuTimeline, lowerBoundByTime } from '../src'

describe('danmaku adapter and timeline', () => {
  const items = convertDandanplayComments([
    { cid: 2, m: '顶部', p: '5,5,16711680,user' },
    { cid: 1, m: '滚动', p: '1,1,16777215,user' },
    { cid: 3, m: '底部', p: '5,4,255,user' },
  ])

  it('转换并稳定排序弹弹play评论', () => {
    expect(items.map((item) => [item.time, item.mode, item.color])).toEqual([
      [1, 'scroll', '#ffffff'],
      [5, 'top', '#ff0000'],
      [5, 'bottom', '#0000ff'],
    ])
  })

  it('兼容本地 B 站弹幕转换生成的十六进制颜色', () => {
    expect(
      convertDandanplayComments([{ cid: 4, m: '本地弹幕', p: '1,1,#66CCFF,user' }])[0]?.color,
    ).toBe('#66ccff')
  })

  it('二分定位边界时间，seek 后不补发已越过弹幕', () => {
    expect(lowerBoundByTime(items, 5)).toBe(1)
    expect(lowerBoundByTime(items, 99)).toBe(3)
    const timeline = new DanmakuTimeline()
    timeline.replace(items, 5)
    expect(timeline.collect(5, 0).map((item) => item.text)).toEqual(['顶部', '底部'])
    timeline.seek(5.01)
    expect(timeline.collect(5.01, 1)).toEqual([])
  })
})

it('历史时钟直接前跳时跳过积压，只保留当前附近弹幕', () => {
  const timeline = new DanmakuTimeline()
  const items = convertDandanplayComments(
    Array.from({ length: 401 }, (_, time) => ({
      cid: time,
      m: String(time),
      p: `${time},1,16777215,user`,
    })),
  )
  timeline.replace(items, 0)
  expect(timeline.collect(400, 0.08).map((item) => item.time)).toEqual([400])
  expect(timeline.collect(400.1, 0.08)).toEqual([])
})

describe('恢复窗口查询', () => {
  const items = [0, 1, 1, 2, 3].map((time, index) => ({
    id: String(index),
    time,
    text: '弹幕',
    mode: 'scroll' as const,
    color: '#fff',
  }))
  it('区间左开右闭，包含零秒和稳定同时间顺序，不移动播放游标', () => {
    const timeline = new DanmakuTimeline()
    timeline.replace(items, 0)
    expect(timeline.range(-15, 0).map((item) => item.id)).toEqual(['0'])
    expect(timeline.range(0, 1).map((item) => item.id)).toEqual(['1', '2'])
    expect(timeline.range(2, 1)).toEqual([])
    expect(timeline.collect(0, 0).map((item) => item.id)).toEqual(['0'])
  })
  it('恢复后跳过目标时刻全部条目，后续条目只发射一次', () => {
    const timeline = new DanmakuTimeline()
    timeline.replace(items, 0)
    timeline.seekAfter(1)
    expect(timeline.collect(1, 0)).toEqual([])
    expect(timeline.collect(2, 0).map((item) => item.id)).toEqual(['3'])
    expect(timeline.collect(2, 0)).toEqual([])
  })
})

it('坏时间、空白文本单条跳过，颜色缺失或部分非法时回退白色', () => {
  const items = convertDandanplayComments(
    ['1,1', '2,5,#12ZZ00', ',1,123', 'x,1,123', '3,1,0', '4,1,'].map((p, cid) => ({
      p,
      cid,
      m: cid === 4 ? ' ' : '文字',
    })),
  )
  expect(items.map((i) => [i.time, i.color])).toEqual([
    [1, '#ffffff'],
    [2, '#ffffff'],
    [4, '#ffffff'],
  ])
})
