/**
 * 示例视频观看中「下载客户端」提示的出现规则（纯函数，便于测试与按数据调整）。
 *
 * 所有时长按示例的实际观看时间计算（不含暂停、拖动与卡顿），只有暂停触发的间隔按真实时间。
 * - 第一次：看满 firstMs；上一次打开页面里连续关掉过 maxConsecutiveDismiss 次时推迟到 firstAfterRejectMs
 * - 之后：距上一次出现再看满 intervalMs；点过「下载」或「×」后改用 slowIntervalMs
 * - 暂停：暂停满 pauseMs，且距上一次出现至少 pauseGapMs（真实时间）；点过「×」后不再由暂停触发
 * - 同一次打开页面最多 maxPerPage 次；连续关掉 maxConsecutiveDismiss 次后本次不再出现
 */
export const SAMPLE_PROMO = {
  firstMs: 20_000,
  firstAfterRejectMs: 5 * 60_000,
  intervalMs: 3 * 60_000,
  slowIntervalMs: 6 * 60_000,
  pauseMs: 2_000,
  pauseGapMs: 2 * 60_000,
  maxPerPage: 6,
  maxConsecutiveDismiss: 2,
  /** 出现后停留多久自动收起；鼠标悬停时暂停计时 */
  visibleMs: 15_000,
} as const

export type PromoOutcome = 'download' | 'dismiss' | 'auto_hide'
export type PromoTrigger = 'first' | 'interval' | 'pause'

export interface PromoState {
  /** 本次打开页面已出现的次数 */
  shown: number
  /** 上一次出现时的实际观看时长 */
  lastShownWatchedMs?: number
  /** 上一次出现时的真实时间（performance.now） */
  lastShownAt?: number
  consecutiveDismiss: number
  /** 点过「下载」或「×」：之后用更长的间隔 */
  slow: boolean
  /** 点过「×」：不再由暂停触发 */
  dismissed: boolean
  /** 第一次出现需要的观看时长 */
  firstMs: number
}

export const createPromoState = (rejectedLastPage = false): PromoState => ({
  shown: 0,
  consecutiveDismiss: 0,
  slow: false,
  dismissed: false,
  firstMs: rejectedLastPage ? SAMPLE_PROMO.firstAfterRejectMs : SAMPLE_PROMO.firstMs,
})

/** 本次打开页面是否已不再出现 */
export const isPromoStopped = (state: PromoState): boolean =>
  state.shown >= SAMPLE_PROMO.maxPerPage ||
  state.consecutiveDismiss >= SAMPLE_PROMO.maxConsecutiveDismiss

/** 按观看时长判断是否该出现；返回触发原因，不该出现时返回 null */
export const promoDueByWatch = (state: PromoState, watchedMs: number): PromoTrigger | null => {
  if (isPromoStopped(state)) return null
  if (state.lastShownWatchedMs === undefined) return watchedMs >= state.firstMs ? 'first' : null
  const interval = state.slow ? SAMPLE_PROMO.slowIntervalMs : SAMPLE_PROMO.intervalMs
  return watchedMs - state.lastShownWatchedMs >= interval ? 'interval' : null
}

/** 暂停满 pauseMs 后是否该出现 */
export const promoDueByPause = (
  state: PromoState,
  watchedMs: number,
  pausedMs: number,
  now: number,
): boolean =>
  !isPromoStopped(state) &&
  !state.dismissed &&
  // 还没到第一次出现的时间就暂停，不提前打扰
  watchedMs >= state.firstMs &&
  pausedMs >= SAMPLE_PROMO.pauseMs &&
  (state.lastShownAt === undefined || now - state.lastShownAt >= SAMPLE_PROMO.pauseGapMs)

export const markPromoShown = (state: PromoState, watchedMs: number, now: number): PromoState => ({
  ...state,
  shown: state.shown + 1,
  lastShownWatchedMs: watchedMs,
  lastShownAt: now,
})

export const applyPromoOutcome = (state: PromoState, outcome: PromoOutcome): PromoState => {
  if (outcome === 'auto_hide') return state
  if (outcome === 'download') return { ...state, slow: true, consecutiveDismiss: 0 }
  return {
    ...state,
    slow: true,
    dismissed: true,
    consecutiveDismiss: state.consecutiveDismiss + 1,
  }
}
