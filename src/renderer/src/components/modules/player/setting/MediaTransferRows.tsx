import { isRemoteKind, isStreamedKind } from '@marchen-dev/shared/media'
import { ipcClient } from '@renderer/lib/client'
import { activeRemoteLeaseAtom, formatMediaBytes } from '@renderer/services/media/remote-progress'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { useAtomValue } from 'jotai'
import { useEffect, useState } from 'react'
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
  const lease = useAtomValue(activeRemoteLeaseAtom)?.id
  const [sample, setSample] = useState<{ lease: string; received: number; speed: number } | null>(
    null,
  )
  const stats = sample?.lease === lease ? sample : null
  useEffect(() => {
    if (!remote || !lease || !ipcClient) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = async () => {
      try {
        const result = await ipcClient!.player.remoteTransfer({ id: lease })
        if (!cancelled) setSample(result ? { ...result, lease } : null)
      } catch {
        if (!cancelled) setSample(null)
      } finally {
        if (!cancelled) timer = setTimeout(refresh, 1000)
      }
    }
    void refresh()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [remote, lease])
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
