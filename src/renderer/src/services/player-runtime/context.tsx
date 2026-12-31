import type {
  PlayerRuntime,
  PlayerRuntimeCommands,
} from '@renderer/features/player/session/runtime'
import type { PlaybackClock, PlaybackState } from '@renderer/features/player/session/types'
import type { PropsWithChildren } from 'react'
import { createContext, use, useEffect, useSyncExternalStore } from 'react'

const PlayerRuntimeContext = createContext<PlayerRuntime | null>(null)

export const PlayerRuntimeProvider = ({
  runtime,
  children,
}: PropsWithChildren<{ runtime: PlayerRuntime | null }>) => (
  <PlayerRuntimeContext value={runtime}>{children}</PlayerRuntimeContext>
)

/** 影视库和播放前的匹配弹窗没有播放会话。 */
export function usePauseForDialog(open: boolean) {
  const runtime = use(PlayerRuntimeContext)
  useEffect(() => {
    return open ? runtime?.pauseForDialog() : undefined
  }, [open, runtime])
}

export const usePlayerRuntime = (): PlayerRuntime => {
  const runtime = use(PlayerRuntimeContext)
  if (!runtime) throw new Error('usePlayerRuntime 必须在 PlayerRuntimeProvider 中使用')
  return runtime
}

export const usePlaybackViewModel = (): PlaybackState => {
  const runtime = usePlayerRuntime()
  return useSyncExternalStore(
    (listener) => runtime.subscribe(listener),
    () => runtime.state,
    () => runtime.state,
  )
}

export const usePlaybackCommands = (): PlayerRuntimeCommands => usePlayerRuntime().commands

export const usePlaybackClock = (): PlaybackClock => usePlayerRuntime().clock
