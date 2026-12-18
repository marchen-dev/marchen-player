import { describe, expect, it } from 'vitest'
import {
  applyPromoOutcome,
  createPromoState,
  isPromoStopped,
  markPromoShown,
  promoDueByPause,
  promoDueByWatch,
  SAMPLE_PROMO,
} from '../promo-policy'

const MIN = 60_000

describe('示例视频下载提示的出现规则', () => {
  it('第一次在看满 20 秒时出现，之后每再看 3 分钟出现一次', () => {
    let state = createPromoState()
    expect(promoDueByWatch(state, 19_000)).toBeNull()
    expect(promoDueByWatch(state, 20_000)).toBe('first')
    state = markPromoShown(state, 20_000, 0)
    expect(promoDueByWatch(state, 20_000 + 3 * MIN - 1)).toBeNull()
    expect(promoDueByWatch(state, 20_000 + 3 * MIN)).toBe('interval')
  })

  it('点了下载仍会出现，但间隔拉长到 6 分钟', () => {
    let state = markPromoShown(createPromoState(), 20_000, 0)
    state = applyPromoOutcome(state, 'download')
    expect(promoDueByWatch(state, 20_000 + 3 * MIN)).toBeNull()
    expect(promoDueByWatch(state, 20_000 + 6 * MIN)).toBe('interval')
    expect(isPromoStopped(state)).toBe(false)
  })

  it('连续关掉两次后本次不再出现，自动收起不算关掉', () => {
    let state = markPromoShown(createPromoState(), 20_000, 0)
    state = applyPromoOutcome(state, 'auto_hide')
    expect(state.consecutiveDismiss).toBe(0)
    state = applyPromoOutcome(state, 'dismiss')
    state = markPromoShown(state, 7 * MIN, 0)
    state = applyPromoOutcome(state, 'dismiss')
    expect(isPromoStopped(state)).toBe(true)
    expect(promoDueByWatch(state, 60 * MIN)).toBeNull()
  })

  it('同一次打开页面最多出现 6 次', () => {
    let state = createPromoState()
    for (let index = 0; index < SAMPLE_PROMO.maxPerPage; index++)
      state = markPromoShown(state, index * 10 * MIN, 0)
    expect(promoDueByWatch(state, 100 * MIN)).toBeNull()
  })

  it('上一次打开页面里拒绝过：第一次推迟到 5 分钟', () => {
    const state = createPromoState(true)
    expect(promoDueByWatch(state, 4 * MIN)).toBeNull()
    expect(promoDueByWatch(state, 5 * MIN)).toBe('first')
  })

  it('暂停满 2 秒且距上次至少 2 分钟才出现；点过关闭后暂停不再触发', () => {
    let state = createPromoState()
    // 还没到第一次出现的观看时长时暂停，不提前打扰
    expect(promoDueByPause(state, 10_000, 5_000, 0)).toBe(false)
    state = markPromoShown(state, 20_000, 1_000)
    expect(promoDueByPause(state, 30_000, 1_999, 1_000 + 2 * MIN)).toBe(false)
    expect(promoDueByPause(state, 30_000, 2_000, 1_000 + 2 * MIN - 1)).toBe(false)
    expect(promoDueByPause(state, 30_000, 2_000, 1_000 + 2 * MIN)).toBe(true)
    state = applyPromoOutcome(state, 'dismiss')
    expect(promoDueByPause(state, 30_000, 2_000, 1_000 + 10 * MIN)).toBe(false)
  })
})
