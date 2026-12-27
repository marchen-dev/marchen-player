import { describe, expect, it } from 'vitest'
import { convertDandanplayComments } from '../danmaku/adapter'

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
