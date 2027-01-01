import { usePlayerState } from '@marchen-dev/player-react'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { playbackStatus } from '@renderer/features/player/status/playback-status'
import { formatMediaBytes } from '@renderer/services/media/remote-progress'
import { useRemoteTransfer } from '@renderer/services/media/use-remote-transfer'
import { useAtomValue } from 'jotai'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

export function PlaybackStatusOverlay({
  dragging,
  remoteStart,
}: {
  dragging: boolean
  remoteStart: boolean
}) {
  const engine = useAtomValue(playerEngineStateAtom)
  const snapshot = usePlayerState((s) => s)
  const status = playbackStatus(snapshot, engine, dragging, remoteStart)
  if (!status) return null
  return (
    <Indicator
      key={
        remoteStart && status.kind === 'preparing'
          ? 'remote-preparing'
          : [snapshot.sessionId, status.kind, status.delay, status.target].join('/')
      }
      status={status}
    />
  )
}

function Indicator({ status }: { status: NonNullable<ReturnType<typeof playbackStatus>> }) {
  const { t } = useTranslation('player')
  const [visible, setVisible] = useState(status.delay === 0)
  useEffect(() => {
    if (!status.delay) return
    const timer = setTimeout(setVisible, status.delay, true)
    return () => clearTimeout(timer)
  }, [status.delay])
  if (!visible) return null
  return (
    <div
      role="status"
      data-playback-status={status.kind}
      className="pointer-events-none absolute inset-0 z-30 grid place-items-center"
    >
      <div className="player-glass bg-player-notice flex items-center gap-2 rounded-full border border-white/12 px-4 py-2 text-sm text-white shadow-md">
        <i
          aria-hidden
          className="icon-[mingcute--loading-line] animate-spin motion-reduce:animate-none"
        />
        {t(`shell.${status.kind}`)}
        {(status.kind === 'preparing' || status.kind === 'buffering') && <Speed />}
      </div>
    </div>
  )
}

function Speed() {
  const stats = useRemoteTransfer()
  if (!stats?.received) return null
  return (
    <span
      data-remote-speed
      aria-hidden
      className="ml-0.5 min-w-[76px] border-l border-white/20 pl-2.5 text-center text-xs leading-[13px] whitespace-nowrap text-white/80 tabular-nums"
    >
      {formatMediaBytes(stats.speed)}/s
    </span>
  )
}
