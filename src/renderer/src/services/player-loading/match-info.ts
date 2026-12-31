import type { LoadingState, ReadyState, ReloadingState } from '@marchen-dev/player-loading'

/** 匹配库实际加载的数量不受显示开关影响，也不包含另行导入的本地弹幕。 */
export function getMatchInfo(state: ReadyState | ReloadingState) {
  const matched = state.match.episodeId > 0
  return {
    matched,
    title: matched ? state.match.animeTitle || state.video.name : state.video.name,
    episode: matched ? state.match.episodeTitle : '',
    count: state.danmaku
      .filter((entry) => entry.type === 'auto')
      .reduce((total, entry) => total + entry.content.comments.length, 0),
    failed: Boolean(state.danmakuLoadFailed || state.recovery?.message),
    canRetry: (state.recovery?.target.episodeId ?? state.match.episodeId) > 0,
    recoveryFailed: Boolean(state.recovery?.message),
    // 优先播放的后台阶段：episodeId 为 0 时可能仍在匹配，不能据此判定为未匹配
    pending: state.background?.phase,
    unmatched: state.danmakuStatus === 'unmatched',
    matchFailed: Boolean(state.matchError),
  }
}

/** 前台已经给过选集机会、用户选择直接播放时不再提示。 */
export function unmatchedNoticeHash(state: LoadingState) {
  if (
    state.step !== 'ready' ||
    state.background ||
    state.danmakuStatus !== 'unmatched' ||
    state.playNowFrom === 'waiting_user' ||
    state.playNowFrom === 'match_failed' ||
    state.recovery?.message
  )
    return
  return state.video.hash
}

/** 只提示本次开播后首次接入的在线弹幕。旧缓存刷新、选集和示例均静默。 */
export function getBackgroundMatchSummary(
  before: LoadingState | undefined,
  state: ReadyState,
  enabled: boolean,
) {
  if (
    !enabled ||
    before?.step !== 'ready' ||
    !before.background ||
    before.video !== state.video ||
    state.background ||
    state.danmakuStatus !== 'loaded' ||
    (state.matchOrigin !== 'auto' && state.matchOrigin !== 'history') ||
    before.danmaku.some((entry) => entry.type === 'auto') ||
    !state.danmaku.some((entry) => entry.type === 'auto' && entry.selected)
  )
    return
  const info = getMatchInfo(state)
  if (!info.matched || info.failed) return
  return { title: [info.title, info.episode].filter(Boolean).join(' · '), count: info.count }
}
