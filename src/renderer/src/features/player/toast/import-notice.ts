import type { PlayerNotice } from './queue'
import { formatNumber, t } from '@renderer/lib/i18n'

export type ImportOutcome =
  | { imported: false; message: string }
  | { imported: true; name: string }
  | { imported: true; total: number; skipped: number }

/** 按单次操作汇总，避免批量拖入时连续弹出多条提示。 */
export function importNotice(results: readonly ImportOutcome[]): PlayerNotice | undefined {
  if (!results.length) return
  let subtitles = 0
  let files = 0
  let total = 0
  let skipped = 0
  let failed = 0
  for (const result of results) {
    if (!result.imported) failed++
    else if ('name' in result) subtitles++
    else {
      files++
      total += result.total
      skipped += result.skipped
    }
  }
  const first = results[0]
  const issue = failed > 0 || skipped > 0
  let message: string
  if (!first.imported && results.length === 1) message = first.message
  else if (failed) {
    const imported = files + subtitles
    message = skipped
      ? t('player:importSummary.incomplete', { imported, failed, skipped: formatNumber(skipped) })
      : t('player:importSummary.failed', { imported, failed })
  } else if (skipped) {
    message = subtitles
      ? t('player:importSummary.mixedSkipped', { subtitles, files, skipped: formatNumber(skipped) })
      : t('player:importSummary.skipped', {
          total: formatNumber(total),
          skipped: formatNumber(skipped),
        })
  } else if (files && subtitles) message = t('player:importSummary.mixed', { subtitles, files })
  else if (subtitles === 1 && first.imported && 'name' in first)
    message = t('player:subtitle.imported', { name: first.name })
  else if (subtitles) message = t('player:importSummary.subtitles', { count: subtitles })
  else if (files > 1)
    message = t('player:importSummary.danmaku', { count: files, total: formatNumber(total) })
  else message = t('danmaku:localImport.imported', { total: formatNumber(total) })
  return {
    key: 'track-import',
    kind: issue ? 'error' : 'success',
    message,
    duration: issue ? (files + subtitles > 0 ? 4000 : 5000) : 2000,
  }
}
