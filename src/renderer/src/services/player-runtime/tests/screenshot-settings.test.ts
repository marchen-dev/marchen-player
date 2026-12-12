import { describe, expect, it } from 'vitest'
import {
  createDefaultScreenshotSettings,
  normalizeScreenshotSettings,
} from '../screenshot/settings'

describe('截图偏好', () => {
  it('默认包含弹幕与字幕、不裁黑边、自动复制、停留 10 秒', () => {
    expect(createDefaultScreenshotSettings()).toEqual({
      danmaku: true,
      subtitle: true,
      cropLetterbox: false,
      autoCopy: true,
      cardDuration: 10,
    })
  })

  it('旧版本没有截图偏好时补齐默认值', () => {
    expect(normalizeScreenshotSettings(undefined)).toEqual(createDefaultScreenshotSettings())
  })

  it('保留合法取值，丢弃非法取值', () => {
    expect(
      normalizeScreenshotSettings({ danmaku: false, autoCopy: 'yes', cardDuration: 'never' }),
    ).toEqual({ ...createDefaultScreenshotSettings(), danmaku: false, cardDuration: 'never' })
    expect(normalizeScreenshotSettings({ cardDuration: 15 }).cardDuration).toBe(10)
  })
})
