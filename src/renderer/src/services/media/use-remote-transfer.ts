import { usePlayerState } from '@marchen-dev/player-react'
import { ipcClient } from '@renderer/lib/client'
import { useQuery } from '@tanstack/react-query'
import { useAtomValue } from 'jotai'
import { useMemo } from 'react'
import { mergeBufferedRanges } from './buffered-ranges'
import { activeRemoteLeaseAtom } from './remote-progress'

/** Share one sample between the timeline, status pill and media details. */
export function useRemoteTransfer(visible = true) {
  const id = useAtomValue(activeRemoteLeaseAtom)?.id
  return useQuery({
    queryKey: ['remote-transfer', id],
    enabled: visible && !!ipcClient && !!id,
    queryFn: () => (id && ipcClient ? ipcClient.player.remoteTransfer({ id }) : null),
    refetchInterval: 500,
    refetchIntervalInBackground: true,
    gcTime: 0,
    staleTime: 0,
    retry: false,
  }).data
}

// 兼容内核的 snapshot.buffered 是音频调度队列，不能视为下载进度。
export function useRemoteBuffer(visible = true) {
  const transfer = useRemoteTransfer(visible)
  const lease = useAtomValue(activeRemoteLeaseAtom)
  const native = usePlayerState((s) => (s.engine === 'native' ? s.buffered : undefined))
  const cached = transfer?.buffered
  const buffered = useMemo(
    () => (lease ? mergeBufferedRanges(native, cached) : undefined),
    [lease, native, cached],
  )
  return { transfer, buffered }
}
