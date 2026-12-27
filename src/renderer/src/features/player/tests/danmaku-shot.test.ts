import { describe, expect, it } from 'vitest'

import { DANMAKU_TEXT_SHADOW_CSS, parseTranslate, readDanmakuShot } from '../danmaku/danmaku-shot'

const source = {
  text: '前方高能',
  transform: 'matrix(1, 0, 0, 1, 320.5, 48)',
  opacity: '1',
  layerOpacity: '0.8',
  width: 120,
  color: 'rgb(255, 255, 255)',
  fontSize: '26px',
  fontFamily: 'sans-serif',
  fontWeight: '600',
}

describe('弹幕快照', () => {
  it('从 matrix 与 matrix3d 中读出平移量', () => {
    expect(parseTranslate('matrix(1, 0, 0, 1, -12.25, 30)')).toEqual({ x: -12.25, y: 30 })
    expect(parseTranslate('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 640, 72, 0, 1)')).toEqual({
      x: 640,
      y: 72,
    })
    expect(parseTranslate('none')).toEqual({ x: 0, y: 0 })
  })

  it('透明度为自身与弹幕层之积，字号转为数值', () => {
    const shot = readDanmakuShot({ ...source, opacity: '0.5' })
    expect(shot).toMatchObject({ x: 320.5, y: 48, fontSize: 26, width: 120, text: '前方高能' })
    expect(shot?.opacity).toBeCloseTo(0.4)
  })

  it('完全透明或没有文字的弹幕不进入快照', () => {
    expect(readDanmakuShot({ ...source, opacity: '0' })).toBeNull()
    expect(readDanmakuShot({ ...source, layerOpacity: '0' })).toBeNull()
    expect(readDanmakuShot({ ...source, text: '' })).toBeNull()
  })

  it('阴影常量与 DOM 上写的 text-shadow 一致', () => {
    expect(DANMAKU_TEXT_SHADOW_CSS).toBe(
      '0px 1px 2px rgb(0 0 0 / 90%), 1px 0px 1px rgb(0 0 0 / 70%)',
    )
  })
})
