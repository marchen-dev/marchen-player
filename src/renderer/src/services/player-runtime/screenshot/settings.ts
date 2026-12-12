/** 预览卡片停留时间（秒）；never 表示不自动关闭 */
export const SCREENSHOT_CARD_DURATIONS = [5, 10, 30, 'never'] as const
export type ScreenshotCardDuration = (typeof SCREENSHOT_CARD_DURATIONS)[number]

/**
 * 截图的全局偏好，所有视频共用，不进单视频 HISTORY。
 * 前三项是每次截图的默认合成选项；预览弹窗里的开关只影响当次截图，不写回这里。
 */
export interface ScreenshotSettings {
  danmaku: boolean
  subtitle: boolean
  cropLetterbox: boolean
  autoCopy: boolean
  cardDuration: ScreenshotCardDuration
}

export const createDefaultScreenshotSettings = (): ScreenshotSettings => ({
  danmaku: true,
  subtitle: true,
  cropLetterbox: false,
  autoCopy: true,
  cardDuration: 10,
})

/** 补齐缺省值并丢弃非法取值，兼容旧版本存储与被手动改坏的设置 */
export function normalizeScreenshotSettings(value: unknown): ScreenshotSettings {
  const defaults = createDefaultScreenshotSettings()
  if (!value || typeof value !== 'object') return defaults
  const settings = value as Partial<Record<keyof ScreenshotSettings, unknown>>
  const flag = (key: 'danmaku' | 'subtitle' | 'cropLetterbox' | 'autoCopy') =>
    typeof settings[key] === 'boolean' ? (settings[key] as boolean) : defaults[key]
  const duration = SCREENSHOT_CARD_DURATIONS.find((option) => option === settings.cardDuration)
  return {
    danmaku: flag('danmaku'),
    subtitle: flag('subtitle'),
    cropLetterbox: flag('cropLetterbox'),
    autoCopy: flag('autoCopy'),
    cardDuration: duration ?? defaults.cardDuration,
  }
}
