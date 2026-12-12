import type { DanmakuPaintContext } from './danmaku-painter'
import type { ScreenshotPlan } from './geometry'
import type { ScreenshotComposeOptions, ScreenshotLayers } from './types'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { paintDanmaku } from './danmaku-painter'
import { isQuarterTurn, planScreenshot } from './geometry'

/** 合成用到的画布能力；真实环境是 OffscreenCanvas 的 2D 上下文，测试里用记录调用的替身 */
export type ScreenshotDrawContext = DanmakuPaintContext &
  Pick<CanvasRenderingContext2D, 'fillRect' | 'drawImage' | 'translate' | 'rotate'> & {
    imageSmoothingQuality: ImageSmoothingQuality
  }

/** 预览卡片缩略图的宽度（像素，按 2 倍像素密度准备） */
const PREVIEW_WIDTH = 640

/**
 * 按合成方案在画布上绘制截图：黑底 → 旋转后的画面（含字幕）→ 弹幕。
 * 字幕与画面在同一个旋转坐标系里绘制，字幕位图拉伸到画面大小；弹幕在屏幕坐标系里，不随画面旋转。
 */
export function drawScreenshot(
  context: ScreenshotDrawContext,
  layers: ScreenshotLayers,
  plan: ScreenshotPlan,
  options: ScreenshotComposeOptions,
) {
  const { rotation } = layers.geometry
  context.fillStyle = '#000'
  context.fillRect(0, 0, plan.width, plan.height)
  context.imageSmoothingQuality = 'high'

  // 画面在输出中的矩形是旋转后的；在旋转坐标系里绘制时宽高要换回片源方向
  const width = isQuarterTurn(rotation) ? plan.video.height : plan.video.width
  const height = isQuarterTurn(rotation) ? plan.video.width : plan.video.height
  context.save()
  context.translate(plan.video.x + plan.video.width / 2, plan.video.y + plan.video.height / 2)
  if (rotation) context.rotate((rotation * Math.PI) / 180)
  context.drawImage(layers.video, -width / 2, -height / 2, width, height)
  if (options.subtitle && layers.subtitle)
    context.drawImage(layers.subtitle, -width / 2, -height / 2, width, height)
  context.restore()

  if (options.danmaku && layers.danmaku.length)
    paintDanmaku(context, layers.danmaku, plan.danmaku, CONTENT_LANG)
}

export interface ComposedScreenshot {
  /** PNG，写剪贴板与保存都用它 */
  blob: Blob
  width: number
  height: number
}

export interface ScreenshotComposition {
  /** 卡片缩略图。小尺寸 JPEG 编码很快，先于完整 PNG 完成，卡片据此尽早带着画面出现 */
  preview: Promise<Blob>
  /** 完整 PNG。原始分辨率编码可能要几百毫秒 */
  result: Promise<ComposedScreenshot>
}

/**
 * 用一份素材按选项合成截图。可以对同一份素材反复调用（切换开关时）。
 * 绘制是同步的；缩略图与完整 PNG 分开编码，互不等待。
 */
export function composeScreenshot(
  layers: ScreenshotLayers,
  options: ScreenshotComposeOptions,
): ScreenshotComposition {
  try {
    const plan = planScreenshot(layers.video.width, layers.video.height, layers.geometry, options)
    const canvas = new OffscreenCanvas(plan.width, plan.height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('截图画布不可用')
    drawScreenshot(context, layers, plan, options)

    const previewWidth = Math.min(PREVIEW_WIDTH, plan.width)
    const previewHeight = Math.max(1, Math.round((plan.height * previewWidth) / plan.width))
    const previewCanvas = new OffscreenCanvas(previewWidth, previewHeight)
    const previewContext = previewCanvas.getContext('2d')
    if (!previewContext) throw new Error('截图画布不可用')
    previewContext.imageSmoothingQuality = 'high'
    previewContext.drawImage(canvas, 0, 0, previewWidth, previewHeight)

    return {
      preview: previewCanvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }),
      result: canvas
        .convertToBlob({ type: 'image/png' })
        .then((blob) => ({ blob, width: plan.width, height: plan.height })),
    }
  } catch (error) {
    const failed = Promise.reject(error)
    // 两个 Promise 共用同一个失败，只由 result 的处理方报告，这里避免未处理拒绝
    failed.catch(() => {})
    return { preview: failed as Promise<Blob>, result: failed as Promise<ComposedScreenshot> }
  }
}
