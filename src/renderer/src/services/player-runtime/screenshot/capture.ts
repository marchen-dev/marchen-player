import type { DanmakuShot } from '@renderer/features/player/danmaku/danmaku-shot'
import type {
  ScreenshotGeometry,
  ScreenshotLayers,
  ScreenshotMeta,
  ScreenshotRotation,
} from './types'
import { fitVideoRect, hasLetterbox } from './geometry'

/**
 * 把一个可绘制对象同步复制成位图。
 *
 * 截图要求画面、字幕、弹幕取自同一时刻，整个采集过程不能有 await；
 * createImageBitmap 是异步的，这里改用 OffscreenCanvas 同步绘制后 transferToImageBitmap。
 */
export function snapshotDrawable(
  source: CanvasImageSource,
  width: number,
  height: number,
): ImageBitmap {
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('截图画布不可用')
  context.drawImage(source, 0, 0, width, height)
  return canvas.transferToImageBitmap()
}

/**
 * 取当前显示的视频帧，原始分辨率。
 * 片源自带的旋转已由 video 元素应用，这里得到的就是片源方向的画面；用户设置的旋转在合成时处理。
 */
export function captureVideoFrame(video: HTMLVideoElement): ImageBitmap {
  const width = video.videoWidth
  const height = video.videoHeight
  if (!width || !height) throw new Error('视频尚未出现画面，无法截图')
  return snapshotDrawable(video, width, height)
}

/** 截图时由字幕与弹幕上下文提供的采集结果 */
export interface SubtitleCapture {
  /** 有字幕轨且处于显示状态 */
  available: boolean
  /** 与画面同方向、覆盖整个画面区域的字幕位图；没有内容时为 null */
  bitmap: ImageBitmap | null
}

export interface DanmakuCapture {
  /** 弹幕层处于显示状态 */
  available: boolean
  shots: DanmakuShot[]
}

export interface CaptureInput {
  video: HTMLVideoElement
  container: { width: number; height: number }
  rotation: ScreenshotRotation
  /** 参数为视频原始分辨率，位图字幕按它重画 */
  captureSubtitle: (videoWidth: number, videoHeight: number) => SubtitleCapture
  captureDanmaku: () => DanmakuCapture
  meta: ScreenshotMeta
}

/**
 * 同一时刻采集三层素材。整个函数是同步的：中间没有 await，画面、字幕与弹幕对应同一帧。
 * 任一步失败时释放已经取到的位图再抛出。
 */
export function captureScreenshotLayers(input: CaptureInput): ScreenshotLayers {
  const video = captureVideoFrame(input.video)
  let subtitle: SubtitleCapture | undefined
  try {
    subtitle = input.captureSubtitle(video.width, video.height)
    const danmaku = input.captureDanmaku()
    const geometry: ScreenshotGeometry = {
      containerWidth: input.container.width,
      containerHeight: input.container.height,
      rotation: input.rotation,
      videoRect: fitVideoRect(video.width, video.height, input.rotation, input.container),
    }
    return {
      video,
      subtitle: subtitle.bitmap,
      danmaku: danmaku.shots,
      geometry,
      available: {
        danmaku: danmaku.available,
        subtitle: subtitle.available,
        letterbox: hasLetterbox(geometry),
      },
      meta: input.meta,
    }
  } catch (error) {
    video.close()
    subtitle?.bitmap?.close()
    throw error
  }
}

/** 释放一份素材持有的位图 */
export function releaseScreenshotLayers(layers: ScreenshotLayers) {
  layers.video.close()
  layers.subtitle?.close()
}
