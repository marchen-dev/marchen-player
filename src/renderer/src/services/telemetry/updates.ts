import type { DesktopUpdateState } from '@marchen-dev/shared/types/update'
import { telemetry } from './client'

/**
 * 桌面更新埋点：主进程把最近一次检查 / 下载的结果放在更新状态的 outcome 里推过来，
 * 这里按编号去重后上报。编号以主进程启动时间起算、跨启动递增，存在 localStorage，
 * 页面重新加载或 Mac 重新打开窗口都不会把同一条结果再报一次。
 */
const REPORTED_KEY = 'marchen:update-outcome-reported'

const readReported = (): number => {
  try {
    return Number(localStorage.getItem(REPORTED_KEY)) || 0
  } catch {
    return 0
  }
}

let reported: number | undefined

export const observeDesktopUpdate = (state: DesktopUpdateState | null | undefined) => {
  const outcome = state?.outcome
  if (!outcome) return
  reported ??= readReported()
  if (outcome.id <= reported) return
  reported = outcome.id
  try {
    localStorage.setItem(REPORTED_KEY, String(outcome.id))
  } catch {
    /* 存不下时只影响页面重载后的去重 */
  }
  if (outcome.kind === 'check') {
    telemetry.capture('desktop_update_checked', {
      source: outcome.source,
      fell_back: outcome.fellBack,
      trigger: outcome.trigger,
      result: outcome.result,
      duration_ms: outcome.durationMs,
      target_version: outcome.targetVersion,
      error_code: outcome.errorCode,
    })
    return
  }
  telemetry.capture('desktop_update_downloaded', {
    source: outcome.source,
    fell_back: outcome.fellBack,
    result: outcome.result,
    duration_ms: outcome.durationMs,
    target_version: outcome.targetVersion,
    mode: outcome.mode,
    fallback_reason: outcome.fallbackReason,
    downloaded_bytes: outcome.downloadedBytes,
    file_size: outcome.fileSize,
    error_code: outcome.errorCode,
  })
}

/** 更新后第一次启动 */
export const reportDesktopUpdateApplied = (fromVersion: string, toVersion: string) =>
  telemetry.capture('desktop_update_applied', { from_version: fromVersion, to_version: toVersion })
