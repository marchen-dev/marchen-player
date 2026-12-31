import type { EnginePreference } from '@renderer/services/player-runtime/engine-policy'
import {
  DANMAKU_FONT_SCALE,
  DEFAULT_DANMAKU_DISPLAY_AREA,
  DEFAULT_DANMAKU_DURATION,
  normalizeDanmakuAppearance,
} from '@renderer/features/player/danmaku/appearance'
import {
  createDefaultDanmakuBlockSettings,
  normalizeDanmakuBlockSettings,
} from '@renderer/features/player/danmaku/danmaku-block-settings'
import { normalizeDanmakuOpacity } from '@renderer/features/player/danmaku/opacity'
import { setPlayFirstReader } from '@renderer/services/player-loading/play-first-policy'
import { normalizeEnginePreference } from '@renderer/services/player-runtime/engine-policy'
import {
  createDefaultScreenshotSettings,
  normalizeScreenshotSettings,
} from '@renderer/services/player-runtime/screenshot/settings'
import { normalizeSubtitleScale } from '@renderer/services/player-runtime/subtitles/font-scale'
import { sampleHost } from '@renderer/services/sample/embed'
import {
  createDefaultDanmakuTranslationSettings,
  normalizeDanmakuTranslationSettings,
} from '@renderer/services/translation/settings'
import { useAtom, useAtomValue } from 'jotai'

import { jotaiStore } from '../store'
import { createSettingATom } from './helper'

const createPlayerDefaultSettings = () => {
  return {
    enginePreference: 'auto' as EnginePreference,
    // SDK 音量范围 0～1，临时静音独立于用户设置的音量。
    volume: 1,
    subtitleScale: 100,
    enableTraditionalToSimplified: false,
    enableAutomaticEpisodeSwitching: false,
    // 新用户首次保存就带上迁移标记，之后手动关闭不会被覆盖。
    playFirstMigrated: true,
    enablePlayFirst: true,
    enableDanmaku: true,
    danmakuOpacity: 100,
    enableMiniProgress: true,
    autoResizeWindow: false,
    // 默认允许单击画面切换播放 / 暂停；已保存的用户选择由设置归一化保留。
    enableClickToTogglePlay: true,
    controllerPosition: { xRatio: 0.5, yRatio: 0.72 },
    // 字号是百分比（100% = 26px）；旧版保存的像素字段 danmakuFontSize 在归一化时迁移
    danmakuFontScale: (sampleHost ? 85 : DANMAKU_FONT_SCALE.default) as number,
    // 一条弹幕滚过屏幕的毫秒数，界面上按「弹幕速度」五档呈现
    danmakuDuration: DEFAULT_DANMAKU_DURATION as string,
    danmakuEndArea: DEFAULT_DANMAKU_DISPLAY_AREA as string,
    // 全局屏蔽规则，对所有视频与弹幕来源生效；只影响显示，不改写缓存与 HISTORY 中的弹幕
    danmakuBlock: createDefaultDanmakuBlockSettings(),
    // 弹幕翻译：全局开关与目标语言；只影响显示，不改写缓存与 HISTORY 中的弹幕
    danmakuTranslation: createDefaultDanmakuTranslationSettings(),
    // 截图：卡片上的弹幕 / 字幕 / 黑边开关与这里是同一份偏好；不存入单视频 HISTORY
    screenshot: createDefaultScreenshotSettings(),
  }
}

const playerSettingAtom = createSettingATom(
  'player',
  createPlayerDefaultSettings,
  (settings) => ({
    // 外观字段迁移并删掉不再使用的旧字段（像素字号、在屏密度），其余字段原样合并。
    // 字号不能先被默认值填上，否则旧版的像素字段永远轮不到迁移
    ...normalizeDanmakuAppearance({
      ...createPlayerDefaultSettings(),
      ...settings,
      danmakuFontScale: settings?.danmakuFontScale,
    }),
    enginePreference: normalizeEnginePreference(settings?.enginePreference),
    volume: Number.isFinite(settings?.volume) ? Math.min(1, Math.max(0, settings.volume)) : 1,
    subtitleScale: normalizeSubtitleScale(settings?.subtitleScale),
    danmakuOpacity: normalizeDanmakuOpacity(settings?.danmakuOpacity),
    danmakuBlock: normalizeDanmakuBlockSettings(settings?.danmakuBlock),
    danmakuTranslation: normalizeDanmakuTranslationSettings(settings?.danmakuTranslation),
    screenshot: normalizeScreenshotSettings(settings?.screenshot),
  }),
  (saved) =>
    saved.playFirstMigrated ? saved : { ...saved, enablePlayFirst: true, playFirstMigrated: true },
)

// 加载服务每次加载开始时读取最新偏好，播放中切换只影响下一次加载
setPlayFirstReader(() => jotaiStore.get(playerSettingAtom).enablePlayFirst)

export { playerSettingAtom }
export const usePlayerSettings = () => useAtom(playerSettingAtom)
export const usePlayerSettingsValue = () => useAtomValue(playerSettingAtom)
