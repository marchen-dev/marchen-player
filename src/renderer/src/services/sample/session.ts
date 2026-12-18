import type { PromoState } from './promo-policy'
import { getStorageNS } from '@renderer/lib/ns'
import { getPlayerLoadingService } from '@renderer/services/player-loading'
import { telemetry } from '@renderer/services/telemetry'
import { createPromoState, isPromoStopped, SAMPLE_PROMO } from './promo-policy'

/**
 * 示例视频在本次打开页面内的会话状态（模块级，随页面生命周期）：
 * 累计观看时长、下载提示的出现状态，以及「看过示例后导入了自己的视频」的转化检测。
 */

/** 上一次打开页面里连续关掉过提示：下次打开页面第一次出现推迟（读取一次后清除） */
const REJECTED_KEY = getStorageNS('sample-promo-rejected')

const readRejectedLastPage = (): boolean => {
  try {
    const rejected = localStorage.getItem(REJECTED_KEY) === '1'
    localStorage.removeItem(REJECTED_KEY)
    return rejected
  } catch {
    return false
  }
}

let promo: PromoState | undefined
let sampleId: string | undefined
let watchedMs = 0
let converted = false
let watchingConversion = false

export const getPromoState = (): PromoState => (promo ??= createPromoState(readRejectedLastPage()))

export const setPromoState = (next: PromoState): void => {
  promo = next
  if (next.consecutiveDismiss >= SAMPLE_PROMO.maxConsecutiveDismiss && isPromoStopped(next)) {
    try {
      localStorage.setItem(REJECTED_KEY, '1')
    } catch {
      /* 存储不可用时只影响下次打开页面的推迟 */
    }
  }
}

/** 本次打开页面里示例累计的实际观看时长（跨多次播放示例累加） */
export const getSampleWatchedMs = (): number => watchedMs
export const addSampleWatchedMs = (ms: number): void => {
  watchedMs += ms
}

/**
 * 记录开始播放示例，并开始检测转化：之后同一次打开页面里第一次加载非示例视频时上报一次 sample_converted。
 */
export const noteSampleStarted = (id: string): void => {
  sampleId = id
  if (watchingConversion || converted) return
  watchingConversion = true
  const subscription = getPlayerLoadingService().state$.subscribe((state) => {
    if (converted || !('video' in state) || !state.video?.source) return
    if (state.video.source.kind === 'sample') return
    converted = true
    telemetry.capture('sample_converted', {
      sample_id: sampleId ?? '',
      watched_ms: Math.round(watchedMs),
      source: state.video.source.kind,
    })
    queueMicrotask(() => subscription.unsubscribe())
  })
}
