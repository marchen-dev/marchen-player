import { usePlayerState } from '@marchen-dev/player-react'
import { formatTime } from '@marchen-dev/player-ui'
import { isRemoteKind, isStreamedKind } from '@marchen-dev/shared/media'
import { formatMediaBytes } from '@renderer/services/media/remote-progress'
import { useRemoteBuffer } from '@renderer/services/media/use-remote-transfer'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { useTranslation } from 'react-i18next'

export function MediaTransferRows() {
  const { t } = useTranslation('player')
  const remote = usePlayerLoadingSelector(
    (state) => 'video' in state && isRemoteKind(state.video.source),
  )
  // 示例视频也是网络来源，但由浏览器直接读取，没有主进程的传输统计
  const streamed = usePlayerLoadingSelector(
    (state) => 'video' in state && isStreamedKind(state.video.source),
  )
  const { transfer: stats, buffered } = useRemoteBuffer(remote)
  const currentTime = usePlayerState((s) => s.currentTime)
  const ahead = buffered?.find(([start, end]) => start <= currentTime && end > currentTime)
  const rows: Array<{ label: string; value: string }> = [
    {
      label: t('mediaInfo.source'),
      value: streamed ? t('mediaInfo.remote') : t('mediaInfo.local'),
    },
  ]
  if (remote)
    rows.push(
      {
        label: t('mediaInfo.receiveSpeed'),
        value: stats ? `${formatMediaBytes(stats.speed)}/s` : '—',
      },
      {
        label: t('mediaInfo.bufferAhead'),
        value: ahead ? formatTime(ahead[1] - currentTime) : '—',
      },
      {
        label: t('mediaInfo.cachedBytes'),
        value: stats?.cachedBytes != null ? formatMediaBytes(stats.cachedBytes) : '—',
      },
      { label: t('mediaInfo.received'), value: stats ? formatMediaBytes(stats.received) : '—' },
    )
  return (
    <>
      {rows.map((row) => (
        <div
          key={row.label}
          className="flex min-h-11 items-start justify-between gap-4 px-4 py-3 text-sm"
        >
          <span className="shrink-0">{row.label}</span>
          <span className="min-w-0 text-right text-[var(--player-settings-muted)] tabular-nums">
            {row.value}
          </span>
        </div>
      ))}
    </>
  )
}
