import type { DurableMediaSource } from '@marchen-dev/shared/media'
import type { PlayerRuntime } from '@renderer/features/player/session/runtime'
import type { PlayerPorts, PlaylistEntry } from '../platform'
import { isSampleKind } from '@marchen-dev/shared/media'
import { usePlayerSettingsValue } from '@renderer/atoms/settings/player'
import { db } from '@renderer/database/db'
import { markEpisodeStarted } from '@renderer/database/lib/library-writer'
import { ipcClient } from '@renderer/lib/client'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { registerUpdatePreparation } from '../update-preparation'
import { PlaybackHistoryAdapter } from './playback-history-adapter'
import { PlaybackSnapshotAdapter } from './playback-snapshot-adapter'
import { resolvePlaylistNeighbors, subscribeAutomaticNext } from './playlist'

// 自动切集会重建播放器，只对紧接着的加载会话跳过首次显示。
const automaticSessions = new WeakMap<ReturnType<typeof usePlayerLoadingService>, number>()

export interface PlaybackSessionObserversOptions {
  video: HTMLVideoElement | null
  runtime: PlayerRuntime | null
  ports: PlayerPorts
  hash?: string
  source?: DurableMediaSource
}

/** 组合历史、截图和双端连播观察者，UI 只拿到可执行的上一集/下一集。 */
export const usePlaybackSessionObservers = ({
  runtime,
  video,
  ports,
  hash,
  source,
}: PlaybackSessionObserversOptions) => {
  const loading = usePlayerLoadingService()
  const { enableAutomaticEpisodeSwitching } = usePlayerSettingsValue()
  const [playlist, setPlaylist] = useState<ReadonlyArray<PlaylistEntry>>([])
  const playlistRef = useRef(playlist)
  playlistRef.current = playlist
  // 当前生效的 source；列表读取返回时 source 已切换则丢弃结果，避免旧目录覆盖新列表
  const activeSourceRef = useRef<DurableMediaSource | undefined>(undefined)

  /** 重新读取列表；结果过期或读取失败时返回 undefined，调用方自行决定回退。 */
  const refreshPlaylist = useCallback(async () => {
    const port = ports.playlist
    if (!port || !source) return undefined
    try {
      const items = await port.list(source)
      if (activeSourceRef.current !== source) return undefined
      setPlaylist(items)
      return items
    } catch (error) {
      console.error('读取播放列表失败', error)
      return undefined
    }
  }, [ports, source])

  useEffect(() => {
    if (!ports.playlist || !source) {
      setPlaylist([])
      return
    }
    activeSourceRef.current = source
    void refreshPlaylist()
    return () => {
      activeSourceRef.current = undefined
    }
  }, [ports, refreshPlaylist, source])

  const { previous, next } = useMemo(
    () => resolvePlaylistNeighbors(playlist, source),
    [playlist, source],
  )

  // 在播放内核的被动 effect 释放旧 video 前复制最后画面。
  const kind = source?.kind
  useLayoutEffect(() => {
    if (!runtime || !hash || !kind || kind === 'sample' || !video || !ports.snapshot) return
    const snapshot = new PlaybackSnapshotAdapter({
      runtime,
      hash,
      logicalId: `${hash}:${kind}`,
      video,
      snapshot: ports.snapshot,
      repository: db.history,
      onError: (error) => reportOperationalError('player', 'history.thumbnail', error, true),
    })
    snapshot.start()
    return () => snapshot.dispose()
  }, [runtime, hash, kind, video, ports])

  useEffect(() => {
    // 示例视频不进入 HISTORY：不同步进度，也不截取历史缩略图
    if (!runtime || !hash || !source || isSampleKind(source)) return
    let active = true
    const isCurrent = (animeId: number, episodeId: number) => {
      const state = loading.currentState
      return (
        active &&
        (state.step === 'ready' || state.step === 'reloading') &&
        state.video.hash === hash &&
        state.match.animeId === animeId &&
        state.match.episodeId === episodeId
      )
    }
    const history = new PlaybackHistoryAdapter({
      runtime,
      hash,
      repository: db.history,
      markStarted: (animeId, episodeId, fileHash) =>
        markEpisodeStarted(animeId, episodeId, fileHash, () => isCurrent(animeId, episodeId)),
      onError: (error) => console.error('同步播放历史失败', error),
    })
    const unregisterUpdate = registerUpdatePreparation(async () => {
      runtime.commands.pause()
      await history.flush()
    })
    let lastPlaying: boolean | undefined
    const notifyPlaying = () => {
      const playing = runtime.state.status === 'playing'
      if (playing === lastPlaying) return
      lastPlaying = playing
      void ipcClient?.app.updatePlaybackState({ playing }).catch(console.error)
    }
    const unsubscribePlaying = runtime.subscribe(notifyPlaying)
    notifyPlaying()
    const matches = loading.state$.subscribe((state) => {
      if (state.step === 'ready' || state.step === 'reloading')
        history.setMatch(state.video.hash, state.match.animeId, state.match.episodeId)
    })
    history.start()
    return () => {
      active = false
      unregisterUpdate()
      unsubscribePlaying()
      void ipcClient?.app.updatePlaybackState({ playing: false }).catch(console.error)
      matches.unsubscribe()
      history.dispose()
    }
  }, [hash, loading, ports, runtime, source])

  // 自动连播需要重新扫描目录，确认没有下一集后才展示结束控件。
  const [finished, setFinished] = useState(false)
  const autoNext = enableAutomaticEpisodeSwitching && !!ports.playlist
  useEffect(() => {
    if (!runtime || !ports.playlist || !source || !autoNext) return
    return subscribeAutomaticNext(
      runtime,
      ports.playlist,
      async () => {
        const items = (await refreshPlaylist()) ?? playlistRef.current
        return resolvePlaylistNeighbors(items, source).next
      },
      (phase) => {
        if (phase === 'advancing') automaticSessions.set(loading, loading.sessionId + 1)
        setFinished(phase === 'finished')
      },
    )
  }, [autoNext, loading, ports, refreshPlaylist, runtime, source])

  return {
    playlist,
    automaticStart: automaticSessions.get(loading) === loading.sessionId,
    waitingForNext: autoNext && !finished,
    refreshPlaylist,
    onSelectPlaylist: ports.playlist?.play,
    onPrevious: previous && ports.playlist ? () => ports.playlist?.play(previous) : undefined,
    onNext: next && ports.playlist ? () => ports.playlist?.play(next) : undefined,
  }
}
