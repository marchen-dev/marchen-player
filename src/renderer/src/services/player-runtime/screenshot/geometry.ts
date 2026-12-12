import type {
  ScreenshotComposeOptions,
  ScreenshotGeometry,
  ScreenshotRect,
  ScreenshotRotation,
} from './types'

/** 浏览器画布单边上限（Chromium 为 32767，取保守值）；超过时整体等比缩小 */
export const SCREENSHOT_MAX_DIMENSION = 16_384

/** 黑边小于这个值（CSS 像素）视为没有黑边，避免取整误差 */
const LETTERBOX_TOLERANCE = 1

export const isQuarterTurn = (rotation: ScreenshotRotation) => rotation === 90 || rotation === 270

/**
 * 视频画面（应用用户旋转后）按 contain 规则放进容器时的显示区域，
 * 与 video 元素 object-fit: contain 加 CSS 旋转后的结果一致。
 */
export function fitVideoRect(
  videoWidth: number,
  videoHeight: number,
  rotation: ScreenshotRotation,
  container: { width: number, height: number },
): ScreenshotRect {
  const rotatedWidth = isQuarterTurn(rotation) ? videoHeight : videoWidth
  const rotatedHeight = isQuarterTurn(rotation) ? videoWidth : videoHeight
  const scale = Math.min(container.width / rotatedWidth, container.height / rotatedHeight)
  const width = rotatedWidth * scale
  const height = rotatedHeight * scale
  return {
    x: (container.width - width) / 2,
    y: (container.height - height) / 2,
    width,
    height,
  }
}

export const hasLetterbox = (geometry: ScreenshotGeometry) =>
  geometry.containerWidth - geometry.videoRect.width > LETTERBOX_TOLERANCE ||
  geometry.containerHeight - geometry.videoRect.height > LETTERBOX_TOLERANCE

/** 合成方案：输出尺寸、画面放在哪里、弹幕层坐标如何换算 */
export interface ScreenshotPlan {
  width: number
  height: number
  /** 旋转后的画面在输出中的位置与大小（输出像素） */
  video: ScreenshotRect
  /** 弹幕层（容器 CSS 像素）→ 输出像素 */
  danmaku: { scale: number, offsetX: number, offsetY: number }
}

/**
 * 计算合成方案。
 *
 * 输出以视频原始分辨率为准：缩放比 = 旋转后的画面宽度 / 画面在屏幕上的显示宽度，
 * 弹幕与黑边都按这个比例放大，因此与画面的比例和屏幕上看到的一致。
 * - 裁剪黑边：只输出画面区域；
 * - 不裁剪：输出整个播放容器，画面居中，黑边里的弹幕保留。
 * 若输出超过画布上限则整体等比缩小。
 */
export function planScreenshot(
  videoWidth: number,
  videoHeight: number,
  geometry: ScreenshotGeometry,
  options: Pick<ScreenshotComposeOptions, 'cropLetterbox'>,
): ScreenshotPlan {
  const { videoRect, rotation } = geometry
  const rotatedWidth = isQuarterTurn(rotation) ? videoHeight : videoWidth
  const crop = options.cropLetterbox || !hasLetterbox(geometry)
  const cssWidth = crop ? videoRect.width : geometry.containerWidth
  const cssHeight = crop ? videoRect.height : geometry.containerHeight
  const nativeScale = rotatedWidth / videoRect.width
  const scale = Math.min(nativeScale, SCREENSHOT_MAX_DIMENSION / Math.max(cssWidth, cssHeight))

  const width = Math.max(1, Math.round(cssWidth * scale))
  const height = Math.max(1, Math.round(cssHeight * scale))
  const offsetX = crop ? videoRect.x : 0
  const offsetY = crop ? videoRect.y : 0
  return {
    width,
    height,
    video: crop
      ? { x: 0, y: 0, width, height }
      : {
          x: videoRect.x * scale,
          y: videoRect.y * scale,
          width: videoRect.width * scale,
          height: videoRect.height * scale,
        },
    danmaku: { scale, offsetX, offsetY },
  }
}
