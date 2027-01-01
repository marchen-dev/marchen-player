import { RouteName } from '@renderer/router/name'

interface Page {
  pathname: string
  search: string
  state: unknown
}

// 只记录应用内可返回的页面；不转发播放参数、临时链接或弹窗状态。
export function playbackOrigin(page: Page) {
  const query = new URLSearchParams(page.search)
  switch (page.pathname) {
    case RouteName.LIBRARY: {
      const anime = Number(query.get('anime'))
      const detail = Number.isSafeInteger(anime) && anime > 0
      const state = page.state
      const libraryOrigin = !!(
        detail &&
        state &&
        typeof state === 'object' &&
        'libraryOrigin' in state &&
        state.libraryOrigin === true
      )
      return {
        path: detail ? `${RouteName.LIBRARY}?anime=${anime}` : RouteName.LIBRARY,
        libraryOrigin,
      }
    }
    case RouteName.MEDIA_SOURCES: {
      const source = query.get('source')
      return {
        path: source
          ? `${RouteName.MEDIA_SOURCES}?source=${encodeURIComponent(source)}`
          : RouteName.MEDIA_SOURCES,
      }
    }
    case RouteName.DOWNLOADS:
      return { path: RouteName.DOWNLOADS }
    default:
      return undefined
  }
}

export function playbackEntry(
  page: Page,
  previous: ReturnType<typeof playbackOrigin>,
  external: boolean,
) {
  const inPlayer = page.pathname === RouteName.PLAYER
  return {
    origin: external ? undefined : inPlayer ? previous : playbackOrigin(page),
    replace: !external || inPlayer,
  }
}
