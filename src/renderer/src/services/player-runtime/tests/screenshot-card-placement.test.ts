import { describe, expect, it } from 'vitest'
import { SCREENSHOT_CARD_MARGIN, screenshotCardBottom } from '../screenshot/card-placement'

const container = { left: 0, top: 0, right: 1280, bottom: 720 }
const card = { width: 280, height: 158 }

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
