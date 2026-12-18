import { SAMPLE_ASSETS_BASE } from '@renderer/lib/env'
import { isWeb } from '@renderer/lib/utils'
import { getPlayerLoadingService } from '@renderer/services/player-loading'
import { telemetry } from '@renderer/services/telemetry'
import { SAMPLE } from './manifest'
import { noteSampleStarted } from './session'
import { createSampleVideo } from './source'

/** 示例入口只在 Web 端、且配置了示例存储桶时出现 */
export const isSampleAvailable = (): boolean => isWeb && SAMPLE_ASSETS_BASE !== null

/** 播放示例视频：跳过识别与匹配，按清单里的剧集直接加载弹幕 */
export const playSample = (): void => {
  if (!SAMPLE_ASSETS_BASE) return
  telemetry.capture('sample_requested', { sample_id: SAMPLE.id })
  noteSampleStarted(SAMPLE.id)
  getPlayerLoadingService().loadSample(createSampleVideo(SAMPLE_ASSETS_BASE), SAMPLE.match)
}
