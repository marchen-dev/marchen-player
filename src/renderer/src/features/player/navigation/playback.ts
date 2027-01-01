import type { RefObject } from 'react'
import { ipcClient } from '@renderer/lib/client'
import { getPlayerLoadingService } from '@renderer/services/player-loading'
import { selectPathBatch } from '@renderer/services/player-loading/file-playlist'
import { createContext, use, useLayoutEffect, useState } from 'react'

export interface HistoryRequest {
  hash: string
  source?: 'history'
}
type View = Map<string, unknown>
export const PlaybackNavigationContext = createContext<{
  view: View
  open: (request?: HistoryRequest, external?: boolean) => boolean
  close: () => void
} | null>(null)

export function cancelPlayback() {
  const service = getPlayerLoadingService()
  if (service.currentState.step !== 'idle') service.cancel()
}

export function useOpenPlayer() {
  return use(PlaybackNavigationContext)!.open
}

// 文件选择期间可能已切换页面或开始另一场播放，此时也不能覆盖新播放列表。
export async function pickVideoPath(openPlayer: () => boolean) {
  const service = getPlayerLoadingService()
  const session = service.sessionId
  const files = await ipcClient?.player.importAnime()
  if (!files?.length || session !== service.sessionId || !openPlayer()) return
  return selectPathBatch(files)[0]
}

export function useClosePlayer() {
  // 官网嵌入播放器由宿主处理 idle 通知，独立于桌面导航。
  return use(PlaybackNavigationContext)?.close ?? cancelPlayback
}

export function useBrowseState<T>(key: string, initial: T, scope = '') {
  const view = use(PlaybackNavigationContext)!.view
  const [value, setValue] = useState(() => {
    const saved = view.get(key) as { scope: string; value: T } | undefined
    return saved?.scope === scope ? saved.value : initial
  })
  useLayoutEffect(() => {
    view.set(key, { scope, value })
  }, [view, key, scope, value])
  return [value, setValue] as const
}

// 列表数据就绪后恢复一次，后续内容更新不打断用户滚动。
export function useBrowseScroll(
  key: string,
  ref: RefObject<HTMLElement | null>,
  ready: boolean,
  scope = '',
) {
  const view = use(PlaybackNavigationContext)!.view
  useLayoutEffect(() => {
    const el = ref.current
    if (!ready || !el) return
    const saved = view.get(key) as { scope: string; top: number } | undefined
    el.scrollTop = saved?.scope === scope ? saved.top : 0
    const save = () => view.set(key, { scope, top: el.scrollTop })
    el.addEventListener('scroll', save)
    return () => el.removeEventListener('scroll', save)
  }, [key, view, ref, ready, scope])
}
