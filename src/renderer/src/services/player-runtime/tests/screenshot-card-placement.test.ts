import { describe, expect, it } from 'vitest'
import {
  reconcileControllerRect,
  SCREENSHOT_CARD_MARGIN,
  screenshotCardBottom,
} from '../screenshot/card-placement'

const container = { left: 0, top: 0, right: 1280, bottom: 720 }
const card = { width: 280, height: 158 }

describe('控制栏位置更新', () => {
  const rect = { left: 10, top: 600, right: 500, bottom: 690 }

  it('拖动回调重复上报相同边界时保留原引用，避免触发布局循环', () => {
    expect(reconcileControllerRect(rect, { ...rect })).toBe(rect)
  })

  it.each(['left', 'top', 'right', 'bottom'] as const)('保留 %s 的亚像素变化', (edge) => {
    const next = { ...rect, [edge]: rect[edge] + 0.5 }
    expect(reconcileControllerRect(rect, next)).toBe(next)
  })

  it('显隐切换时更新避让区域', () => {
    expect(reconcileControllerRect(null, rect)).toBe(rect)
    expect(reconcileControllerRect(rect, null)).toBeNull()
  })
})

describe('截图卡片位置', () => {
  it('默认贴在左下角', () => {
    expect(screenshotCardBottom(container, card, null)).toBe(SCREENSHOT_CARD_MARGIN)
    // 控制栏在下方居中、不与左下角重叠
    expect(
      screenshotCardBottom(container, card, { left: 400, right: 880, top: 600, bottom: 680 }),
    ).toBe(SCREENSHOT_CARD_MARGIN)
  })

  it('控制栏被拖到左下角时移到控制栏上方', () => {
    expect(
      screenshotCardBottom(container, card, { left: 10, right: 500, top: 600, bottom: 690 }),
    ).toBe(720 - 600 + 12)
  })

  it('上方放不下时保持原位', () => {
    expect(
      screenshotCardBottom(container, card, { left: 10, right: 500, top: 40, bottom: 710 }),
    ).toBe(SCREENSHOT_CARD_MARGIN)
  })
})
