import type { RefObject } from 'react'
import type { ScreenshotRotation } from './types'
import { UserError } from '@marchen-dev/shared/errors'
import { playerToast } from '@renderer/atoms/player-toast'
import { markNewFeatureSeen } from '@renderer/atoms/settings/app'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { jotaiStore } from '@renderer/atoms/store'
import { useNativeDanmaku } from '@renderer/features/player/danmaku'
import { describeError } from '@renderer/lib/errors'
import { t } from '@renderer/lib/i18n'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { usePlaybackClock, usePlayerRuntime } from '../context'
import { useNativeSubtitles } from '../subtitles'
import { captureScreenshotLayers } from './capture'
import { screenshotPlatform } from './platform'
import { ScreenshotSession } from './session'

/** 全应用只有一个截图会话：同一时间只有一张截图卡片 */
export const screenshotSession = new ScreenshotSession(() => screenshotPlatform)

export const useScreenshotCard = () =>
  useSyncExternalStore(screenshotSession.subscribe, screenshotSession.getSnapshot)

/** video 是否已有可截取的画面；换片、清空时随事件更新 */
const hasFrame = (video: HTMLVideoElement | null) =>
  Boolean(video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth)

const FRAME_EVENTS = ['loadeddata', 'emptied', 'resize', 'playing', 'seeked'] as const

/** 订阅 video 的帧状态变化，换片、清空时按钮随之可用 / 不可用 */
const useVideoFrameReady = (video: HTMLVideoElement | null) => {
  const subscribe = useCallback(
    (listener: () => void) => {
      if (!video) return () => {}
      for (const event of FRAME_EVENTS) video.addEventListener(event, listener)
      return () => {
        for (const event of FRAME_EVENTS) video.removeEventListener(event, listener)
      }
    },
    [video],
  )
  return useSyncExternalStore(subscribe, () => hasFrame(video))
}

interface ScreenshotMedia {
  hash: string
  name: string
  animeTitle?: string
  episodeTitle?: string
}

const sameMedia = (a: ScreenshotMedia | null, b: ScreenshotMedia | null) =>
  a === b ||
  Boolean(
    a &&
    b &&
    a.hash === b.hash &&
    a.name === b.name &&
    a.animeTitle === b.animeTitle &&
    a.episodeTitle === b.episodeTitle,
  )

interface PlayerScreenshotOptions {
  /** 当前生效内核的输出 video（原生内核或兼容内核的呈现元素） */
  video: HTMLVideoElement | null
  /** 覆盖整个播放区域的元素，弹幕坐标以它为准 */
  containerRef: RefObject<HTMLElement | null>
  rotation: ScreenshotRotation
}

/**
 * 截图入口共用的动作：快捷键与控制栏按钮都调用 take。
 * take 必须在用户手势内同步调用：采集是同步的，自动复制也在这里同步发起。
 */
export function usePlayerScreenshot({ video, containerRef, rotation }: PlayerScreenshotOptions) {
  const runtime = usePlayerRuntime()
  const clock = usePlaybackClock()
  const { captureDanmaku } = useNativeDanmaku()
  const { captureSubtitle } = useNativeSubtitles()
  const frameReady = useVideoFrameReady(video)
  const media = usePlayerLoadingSelector<ScreenshotMedia | null>(
    (state) =>
      state.step === 'ready' || state.step === 'reloading'
        ? {
            hash: state.video.hash,
            name: state.video.name,
            animeTitle: state.match.episodeId ? state.match.animeTitle : undefined,
            episodeTitle: state.match.episodeId ? state.match.episodeTitle : undefined,
          }
        : null,
    sameMedia,
  )
  const ready = frameReady && Boolean(runtime.presentation?.firstFrame ?? true) && Boolean(media)

  // 换片或离开播放页时关闭卡片并释放素材
  const hash = media?.hash
  useEffect(() => () => screenshotSession.close(), [hash])

  const take = useCallback(
    (trigger: 'shortcut' | 'button') => {
      const container = containerRef.current
      if (!video || !container || !media || !hasFrame(video)) return
      if (runtime.presentation && !runtime.presentation.firstFrame) return
      const { screenshot } = jotaiStore.get(playerSettingAtom)
      let layers
      try {
        layers = captureScreenshotLayers({
          video,
          container: { width: container.clientWidth, height: container.clientHeight },
          rotation,
          captureSubtitle,
          captureDanmaku,
          meta: {
            animeTitle: media.animeTitle,
            episodeTitle: media.episodeTitle,
            fileName: media.name,
            time: clock.now(),
          },
        })
      } catch (cause) {
        const error = new UserError('screenshot.capture_failed', '截图采集失败', undefined, {
          cause,
        })
        reportOperationalError('player', 'screenshot_capture', error, true)
        playerToast.push({
          key: 'screenshot-capture_failed',
          kind: 'error',
          message: describeError(error, t('errors:screenshot.capture_failed')),
        })
        return
      }
      screenshotSession.open(layers, screenshot, screenshot.autoCopy)
      markNewFeatureSeen('screenshot')
      captureFeatureUsed('screenshot', 'capture', trigger)
    },
    [captureDanmaku, captureSubtitle, clock, containerRef, media, rotation, runtime, video],
  )

  return { ready, take }
}
