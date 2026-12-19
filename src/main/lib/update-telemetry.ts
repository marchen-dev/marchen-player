/**
 * 更新埋点用的辅助：把 electron-updater 的错误、日志整理成稳定的错误码与下载方式。
 *
 * electron-updater 差分下载失败时只写一条 error 日志就静默退回完整下载，事件里拿不到，
 * 所以给它的 logger 套一层，从日志里识别「尝试了差分」「差分失败的原因」。
 */

/** 从更新错误里取稳定错误码：优先 electron-updater 的 code，其次网络错误名与 HTTP 状态码 */
export const updateErrorCode = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code === 'string' && /^[A-Z][\w-]*$/i.test(code)) return code
  const message = error instanceof Error ? error.message : String(error)
  const net = /net::(ERR_[A-Z_]+)/.exec(message)
  if (net) return net[1]!
  const http = /HttpError: (\d{3})|status(?:Code)? (\d{3})/.exec(message)
  if (http) return `http_${http[1] ?? http[2]}`
  if (/sha512 checksum mismatch/i.test(message)) return 'checksum_mismatch'
  if (/timeout|timed out/i.test(message)) return 'timeout'
  return 'unknown'
}

/** 差分下载失败、退回完整下载的原因（来自 electron-updater 的错误日志） */
export const differentialFallbackReason = (message: string): string => {
  if (/Unsupported client range|\b501\b/.test(message)) return 'range_unsupported'
  if (/ENOENT/.test(message)) return 'old_installer_missing'
  if (/blockmap/i.test(message) && /\b404\b/.test(message)) return 'blockmap_missing'
  if (/blockmap/i.test(message)) return 'blockmap_invalid'
  if (/sha512|checksum/i.test(message)) return 'checksum_mismatch'
  const net = /net::(ERR_[A-Z_]+)/.exec(message)
  if (net) return net[1]!
  return 'other'
}

/** 一次下载的过程记录：是否尝试差分、是否退回、最后的进度 */
export class UpdateDownloadTracker {
  differentialAttempted = false
  fallbackReason: string | undefined
  transferred: number | undefined

  /** 识别 electron-updater 的日志；只关心差分相关的几条 */
  observeLog(level: 'info' | 'warn' | 'error', args: unknown[]) {
    const message = args
      .map((item) => (item instanceof Error ? item.message : String(item)))
      .join(' ')
    if (level === 'info' && message.startsWith('Download block maps'))
      this.differentialAttempted = true
    if (level === 'error' && message.startsWith('Cannot download differentially')) {
      this.fallbackReason = differentialFallbackReason(message)
    }
  }

  observeProgress(transferred: number) {
    this.transferred = transferred
  }

  get mode(): 'differential' | 'full' {
    return this.differentialAttempted && !this.fallbackReason ? 'differential' : 'full'
  }
}
