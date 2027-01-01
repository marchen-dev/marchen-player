import type { PropsWithChildren } from 'react'
import type { playbackOrigin } from './origin'
import type { HistoryRequest } from './playback'
import { RouteName } from '@renderer/router/name'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { playbackEntry } from './origin'
import { cancelPlayback, PlaybackNavigationContext } from './playback'

export function PlaybackNavigation({ children }: PropsWithChildren) {
  const location = useLocation()
  const navigate = useNavigate()
  const originRef = useRef<ReturnType<typeof playbackOrigin>>(undefined)
  const activeRef = useRef(location)
  // 只跨一次播放保留浏览状态。正常切换 Tab 时丢弃，搜索词不进 URL、历史或持久化存储。
  const { pathname } = location
  const [page, setPage] = useState(() => ({ pathname, view: new Map<string, unknown>() }))
  if (page.pathname !== pathname) {
    const returning = page.pathname === RouteName.PLAYER && location.state?.fromPlayback === true
    setPage({ pathname, view: returning || pathname === RouteName.PLAYER ? page.view : new Map() })
  }

  useLayoutEffect(() => {
    const leaving = activeRef.current.pathname === RouteName.PLAYER && pathname !== RouteName.PLAYER
    activeRef.current = location
    if (leaving) {
      // 侧栏、系统打开种子等直接导航优先，不能再跳回旧页面。
      originRef.current = undefined
      cancelPlayback()
    }
  }, [location, pathname])

  const open = useCallback(
    (request?: HistoryRequest, external = false) => {
      // 下载任务取路径、菜单选择文件期间用户可能已经离开。
      if (activeRef.current !== location) return false
      if (!request && !external && pathname === RouteName.PLAYER) return true
      const entry = playbackEntry(location, originRef.current, external)
      originRef.current = entry.origin
      // 成对替换，保留影视库详情页下方的列表历史，避免返回时再次进入播放器。
      void navigate(RouteName.PLAYER, {
        replace: entry.replace,
        state: request,
      })
      return true
    },
    [location, navigate, pathname],
  )

  const close = useCallback(() => {
    const target = originRef.current
    originRef.current = undefined
    if (target && activeRef.current.pathname === RouteName.PLAYER) {
      void navigate(target.path, {
        replace: true,
        state: { fromPlayback: true, libraryOrigin: target.libraryOrigin },
        flushSync: true,
      })
    }
    cancelPlayback()
  }, [navigate])
  const value = useMemo(() => ({ view: page.view, open, close }), [page, open, close])
  return <PlaybackNavigationContext value={value}>{children}</PlaybackNavigationContext>
}
