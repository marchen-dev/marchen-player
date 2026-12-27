import type { DanmakuShot } from '@renderer/features/player/danmaku/danmaku-shot'

/** 用户在播放器里设置的画面旋转（CSS 旋转，不含片源自带的旋转信息） */
export type ScreenshotRotation = 0 | 90 | 180 | 270

/** 矩形，单位为 CSS 像素 */
export interface ScreenshotRect {
  x: number
  y: number
  width: number
  height: number
}

/** 截图时刻播放器的几何信息，坐标都相对播放容器（CSS 像素） */
export interface ScreenshotGeometry {
  containerWidth: number
  containerHeight: number
  /** 视频画面（旋转后）在容器中的显示区域，不含黑边 */
  videoRect: ScreenshotRect
  rotation: ScreenshotRotation
}

/** 截图时刻屏幕上有没有对应内容；没有的不能在卡片上"打开" */
export interface ScreenshotAvailability {
  /** 弹幕层处于显示状态（即使此刻没有在屏弹幕） */
  danmaku: boolean
  /** 有字幕轨且处于显示状态 */
  subtitle: boolean
  /** 画面与容器比例不同，存在黑边 */
  letterbox: boolean
}

/** 用于生成文件名的元信息 */
export interface ScreenshotMeta {
  animeTitle?: string
  episodeTitle?: string
  /** 视频文件名或网络地址中的名称，未匹配到番剧时代替标题 */
  fileName: string
  /** 截图时刻的播放位置（秒） */
  time: number
}

/**
 * 截图时刻采集到的全部素材。三层分开保存，切换卡片上的开关时用同一份素材重新合成；
 * 位图由持有者负责在替换或关闭时 close()。
 */
export interface ScreenshotLayers {
  /** 画面，片源自身方向（未应用用户旋转），原始分辨率 */
  video: ImageBitmap
  /** 字幕，与画面同方向、覆盖整个画面区域；分辨率可以与画面不同，合成时拉伸 */
  subtitle: ImageBitmap | null
  /** 在屏弹幕，坐标相对播放容器 */
  danmaku: DanmakuShot[]
  geometry: ScreenshotGeometry
  available: ScreenshotAvailability
  meta: ScreenshotMeta
}

/** 合成选项，对应全局截图偏好与卡片上的三个开关 */
export interface ScreenshotComposeOptions {
  danmaku: boolean
  subtitle: boolean
  cropLetterbox: boolean
}
