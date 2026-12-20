import { describeError } from '@renderer/lib/errors'
import { formatNumber, t } from '@renderer/lib/i18n'
import queryClient from '@renderer/lib/query-client'
import { importLocalDanmaku } from '@renderer/services/danmaku/local-import'
import { getPlayerLoadingService } from '@renderer/services/player-loading'
import { danmakuSourceQueryKey } from './setting/danmaku-source-context'

/** 文件选择与拖放共用来源更新、缓存失效和反馈口径。 */
export async function addDanmakuFile(file: File, signal: AbortSignal) {
  try {
    const result = await importLocalDanmaku(file, getPlayerLoadingService(), signal)
    if (!result) return
    void queryClient.invalidateQueries({ queryKey: [danmakuSourceQueryKey, result.hash] })
    const total = formatNumber(result.entry.content.count)
    const message = result.skippedCount
      ? t('danmaku:localImport.importedSkipped', {
          total,
          skipped: formatNumber(result.skippedCount),
        })
      : t('danmaku:localImport.imported', { total })
    return { imported: true, message }
  } catch (error) {
    if (signal.aborted) return
    return {
      imported: false,
      message: describeError(error, t('danmaku:localImport.failed'), { domain: 'localDanmaku' }),
    }
  }
}
