import type { MediaPresentation } from '@renderer/features/player/session/types'
import { t } from '@renderer/lib/i18n'

/** 解码说明的原因码：多线程运行时不可用，退回单线程。兼容内核的适配层写入，这里负责显示 */
export const SINGLE_THREAD_FALLBACK = 'single-thread-fallback'

export interface PlaybackInfoRow {
  label: string
  value: string
}
function videoCodecName(codec?: string) {
  const value = codec?.trim().toLowerCase()
  switch (value) {
    case 'avc':
    case 'h264':
      return 'H.264'
    case 'hevc':
    case 'h265':
      return 'H.265'
    case 'prores':
      return 'ProRes'
    case 'av1':
    case 'vp9':
    case 'vp8':
      return value.toUpperCase()
    default:
      return undefined
  }
}

export const createPlaybackInfoRows = (
  info: MediaPresentation | undefined,
  diagnostics: boolean,
): PlaybackInfoRow[] => {
  if (!info) return []
  const rows: PlaybackInfoRow[] = []
  const codec = videoCodecName(info.videoCodec)
  if (codec || diagnostics)
    rows.push({ label: t('player:mediaInfo.codec'), value: codec ?? t('player:mediaInfo.noData') })
  if (info.width && info.height)
    rows.push({ label: t('player:mediaInfo.size'), value: `${info.width} × ${info.height}` })
  if (info.videoFrameRate && Number.isFinite(info.videoFrameRate) && info.videoFrameRate > 0)
    rows.push({
      label: t('player:mediaInfo.frameRate'),
      value: t('player:mediaInfo.frameRateValue', {
        fps: Number(info.videoFrameRate.toFixed(3)),
      }),
    })
  if (!diagnostics) return rows
  // WebCodecs 是接口名，不翻译
  const backend =
    info.backend === 'webcodecs' ? 'WebCodecs' : t(`player:mediaInfo.backend.${info.backend}`)
  rows.push({ label: t('player:mediaInfo.decoder'), value: backend })
  if (info.presenter) rows.push({ label: t('player:mediaInfo.presenter'), value: 'video' })
  if (info.sourceTransfer)
    rows.push({ label: t('player:mediaInfo.transfer'), value: info.sourceTransfer })
  rows.push({
    label: t('player:mediaInfo.decodeFps'),
    value:
      info.decodeFps !== undefined && Number.isFinite(info.decodeFps) && info.decodeFps >= 0
        ? `${info.decodeFps.toFixed(1)} fps`
        : t('player:mediaInfo.noData'),
  })
  if (info.colorOutput)
    rows.push({
      label: t('player:mediaInfo.colorOutput'),
      value:
        info.colorOutput === 'browser-managed'
          ? t('player:mediaInfo.browserManaged')
          : info.colorOutput === 'hdr-to-sdr'
            ? 'HDR → SDR'
            : 'SDR',
    })
  if (info.decodeThreads)
    rows.push({ label: t('player:mediaInfo.threads'), value: String(info.decodeThreads) })
  if (info.decoderWorkerCount)
    rows.push({
      label: t('player:mediaInfo.workers'),
      value: t('player:mediaInfo.workersValue', { total: info.decoderWorkerCount }),
    })
  if (info.linearMemoryBytes)
    rows.push({
      label: t('player:mediaInfo.memory'),
      value: `${(info.linearMemoryBytes / 1024 / 1024).toFixed(1)} MiB`,
    })
  if (info.fallbackReason)
    rows.push({
      label: t('player:mediaInfo.note'),
      // 说明以原因码传递，在这里换成当前语言的文字；未知的原因码原样显示
      value:
        info.fallbackReason === SINGLE_THREAD_FALLBACK
          ? t('player:mediaInfo.singleThreadFallback')
          : info.fallbackReason,
    })
  return rows
}
