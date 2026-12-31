import { expect, it } from 'vitest'
import { applySubtitleLayout, computeSubtitleLayout } from '../subtitles/canvas-layout'

it('拖动时字幕跟随画面但不清屏，逐步放大时仍更新画布分辨率', () => {
  const canvas = { width: 300, height: 150, style: {} } as HTMLCanvasElement
  const resize = (containerWidth: number) => {
    const layout = computeSubtitleLayout({
      videoWidth: 1920,
      videoHeight: 1080,
      containerWidth,
      containerHeight: 454,
      rotation: 0,
      pixelRatio: 1.75,
    })!
    return applySubtitleLayout(canvas, layout)
  }
  expect(resize(804)).toBe(true)
  for (const width of [805, 804, 805, 806]) {
    expect(resize(width)).toBe(false)
    expect(canvas.style.width).toBe(`${width}px`)
    expect(canvas.width).toBe(1407)
    expect(canvas.height).toBe(791)
  }
  expect(resize(807)).toBe(true)
  expect(canvas.width).toBe(1412)
})
