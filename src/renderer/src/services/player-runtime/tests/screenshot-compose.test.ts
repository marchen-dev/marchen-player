import type { ScreenshotDrawContext } from '../screenshot/compose'
import type { ScreenshotGeometry, ScreenshotLayers } from '../screenshot/types'
import { describe, expect, it } from 'vitest'
import { drawScreenshot } from '../screenshot/compose'
import { paintDanmaku } from '../screenshot/danmaku-painter'
import { fitVideoRect, hasLetterbox, planScreenshot, SCREENSHOT_MAX_DIMENSION } from '../screenshot/geometry'

const geometryOf = (
  videoWidth: number,
  videoHeight: number,
  container: { width: number, height: number },
  rotation: ScreenshotGeometry['rotation'] = 0,
): ScreenshotGeometry => ({
  containerWidth: container.width,
  containerHeight: container.height,
  rotation,
  videoRect: fitVideoRect(videoWidth, videoHeight, rotation, container),
})

describe('截图合成方案', () => {
  it('裁剪黑边时输出视频原始分辨率', () => {
    const geometry = geometryOf(1920, 1080, { width: 1280, height: 900 })
    const plan = planScreenshot(1920, 1080, geometry, { cropLetterbox: true })
    expect([plan.width, plan.height]).toEqual([1920, 1080])
    expect(plan.video).toEqual({ x: 0, y: 0, width: 1920, height: 1080 })
    // 弹幕层坐标先减去画面在容器中的偏移，再放大 1.5 倍
    expect(plan.danmaku.scale).toBeCloseTo(1.5)
    expect(plan.danmaku.offsetX).toBe(0)
    expect(plan.danmaku.offsetY).toBeCloseTo(90)
  })

  it('不裁剪时输出整个容器，画面居中', () => {
    const geometry = geometryOf(1920, 1080, { width: 2560, height: 1080 })
    const plan = planScreenshot(1920, 1080, geometry, { cropLetterbox: false })
    expect([plan.width, plan.height]).toEqual([2560, 1080])
    expect(plan.video).toEqual({ x: 320, y: 0, width: 1920, height: 1080 })
    expect(plan.danmaku).toEqual({ scale: 1, offsetX: 0, offsetY: 0 })
  })

  it('画面没有黑边时两种选项结果相同', () => {
    const geometry = geometryOf(1920, 1080, { width: 1280, height: 720 })
    expect(hasLetterbox(geometry)).toBe(false)
    expect(planScreenshot(1920, 1080, geometry, { cropLetterbox: false })).toEqual(
      planScreenshot(1920, 1080, geometry, { cropLetterbox: true }),
    )
  })

  it('旋转 90° 时输出为竖向', () => {
    const geometry = geometryOf(1920, 1080, { width: 1600, height: 900 }, 90)
    const plan = planScreenshot(1920, 1080, geometry, { cropLetterbox: true })
    expect([plan.width, plan.height]).toEqual([1080, 1920])
  })

  it('超过画布上限时整体等比缩小', () => {
    // 4K 画面放在很高的窄窗口里，不裁剪时容器按原始比例放大会超出上限
    const geometry = geometryOf(3840, 2160, { width: 400, height: 3000 })
    const plan = planScreenshot(3840, 2160, geometry, { cropLetterbox: false })
    expect(Math.max(plan.width, plan.height)).toBeLessThanOrEqual(SCREENSHOT_MAX_DIMENSION)
    expect(plan.width / plan.height).toBeCloseTo(400 / 3000, 2)
  })
})

/** 记录绘制调用的画布替身 */
function createRecorder() {
  const calls: string[] = []
  const context = {
    calls,
    fillStyle: '',
    font: '',
    globalAlpha: 1,
    shadowColor: '',
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    textBaseline: 'alphabetic',
    textAlign: 'left',
    imageSmoothingQuality: 'low',
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate ${x} ${y}`),
    rotate: (angle: number) => calls.push(`rotate ${angle.toFixed(3)}`),
    fillRect: (x: number, y: number, w: number, h: number) => calls.push(`fillRect ${x} ${y} ${w} ${h}`),
    drawImage: (image: { name: string }, x: number, y: number, w: number, h: number) =>
      calls.push(`drawImage ${image.name} ${x} ${y} ${w} ${h}`),
    fillText: (text: string) => calls.push(`fillText ${text}`),
    measureText: () => ({ width: 52, fontBoundingBoxAscent: 20, fontBoundingBoxDescent: 6 }),
  }
  return context as unknown as ScreenshotDrawContext & { calls: string[] }
}

const layersOf = (overrides: Partial<ScreenshotLayers> = {}): ScreenshotLayers => {
  const geometry = geometryOf(1920, 1080, { width: 1920, height: 1080 })
  return {
    video: { name: 'video', width: 1920, height: 1080 } as unknown as ImageBitmap,
    subtitle: { name: 'subtitle', width: 3840, height: 2160 } as unknown as ImageBitmap,
    danmaku: [
      { text: '弹幕', x: 10, y: 20, width: 52, color: '#fff', fontSize: 26, fontFamily: 'sans-serif', fontWeight: '600', opacity: 1 },
    ],
    geometry,
    available: { danmaku: true, subtitle: true, letterbox: false },
    meta: { fileName: 'a.mkv', time: 1 },
    ...overrides,
  }
}

describe('截图绘制', () => {
  it('依次绘制画面、字幕、弹幕，字幕拉伸到画面大小', () => {
    const context = createRecorder()
    const layers = layersOf()
    const plan = planScreenshot(1920, 1080, layers.geometry, { cropLetterbox: true })
    drawScreenshot(context, layers, plan, { danmaku: true, subtitle: true, cropLetterbox: true })
    const draws = context.calls.filter((call) => call.startsWith('drawImage') || call.startsWith('fillText'))
    expect(draws[0]).toBe('drawImage video -960 -540 1920 1080')
    expect(draws[1]).toBe('drawImage subtitle -960 -540 1920 1080')
    // 两层阴影各一次，再画一次文字本体
    expect(draws.slice(2)).toEqual(['fillText 弹幕', 'fillText 弹幕', 'fillText 弹幕'])
  })

  it('关闭字幕与弹幕时只画画面', () => {
    const context = createRecorder()
    const layers = layersOf()
    const plan = planScreenshot(1920, 1080, layers.geometry, { cropLetterbox: true })
    drawScreenshot(context, layers, plan, { danmaku: false, subtitle: false, cropLetterbox: true })
    expect(context.calls.filter((call) => call.startsWith('drawImage'))).toEqual([
      'drawImage video -960 -540 1920 1080',
    ])
    expect(context.calls.some((call) => call.startsWith('fillText'))).toBe(false)
  })

  it('旋转 90° 时在旋转坐标系里按片源方向绘制', () => {
    const context = createRecorder()
    const layers = layersOf({ geometry: geometryOf(1920, 1080, { width: 1600, height: 900 }, 90) })
    const plan = planScreenshot(1920, 1080, layers.geometry, { cropLetterbox: true })
    drawScreenshot(context, layers, plan, { danmaku: false, subtitle: false, cropLetterbox: true })
    expect(context.calls).toContain('translate 540 960')
    expect(context.calls).toContain(`rotate ${(Math.PI / 2).toFixed(3)}`)
    expect(context.calls).toContain('drawImage video -960 -540 1920 1080')
  })
})

describe('半透明弹幕', () => {
  const shot = { text: '弹幕', x: 10, y: 20, width: 52, color: '#fff', fontSize: 26, fontFamily: 'sans-serif', fontWeight: '600' }
  const transform = { scale: 1, offsetX: 0, offsetY: 0 }

  it('先不透明地画进临时画布，再整体按透明度贴到输出上', () => {
    const output = createRecorder()
    const layer = createRecorder()
    const canvas = { name: 'scratch', width: 1, height: 1 }
    const alphas: number[] = []
    const drawImage = output.drawImage
    output.drawImage = ((...args: Parameters<typeof drawImage>) => {
      alphas.push(output.globalAlpha)
      return drawImage(...args)
    }) as typeof drawImage
    paintDanmaku(output, [{ ...shot, opacity: 0.5 }], transform, undefined, () => ({
      canvas: canvas as unknown as OffscreenCanvas,
      context: layer,
    }))
    // 阴影与文字都在临时画布里以不透明方式绘制，输出画布上不直接画字
    expect(layer.globalAlpha).toBe(1)
    expect(layer.calls.filter((call) => call.startsWith('fillText'))).toHaveLength(3)
    expect(output.calls.some((call) => call.startsWith('fillText'))).toBe(false)
    expect(output.calls.filter((call) => call.startsWith('drawImage scratch'))).toHaveLength(1)
    expect(alphas).toEqual([0.5])
    // 临时画布覆盖文字与阴影余量
    expect(canvas.width).toBeGreaterThan(52)
    expect(canvas.height).toBeGreaterThan(26 * 1.35)
  })

  it('不透明弹幕直接画在输出画布上，不创建临时画布', () => {
    const output = createRecorder()
    let created = 0
    paintDanmaku(output, [{ ...shot, opacity: 1 }], transform, undefined, () => {
      created += 1
      return null
    })
    expect(created).toBe(0)
    expect(output.calls.filter((call) => call.startsWith('fillText'))).toHaveLength(3)
  })
})
