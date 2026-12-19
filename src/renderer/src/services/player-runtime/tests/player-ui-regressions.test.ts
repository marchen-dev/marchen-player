import type { DanmakuPlacement } from '@marchen/danmaku-engine'
import { readFileSync } from 'node:fs'
import { canStartControllerDrag } from '@marchen/player-ui/controls/controller-drag'
import {
  placePreviewBubble,
  timelineTimeFromPointer,
} from '@marchen/player-ui/controls/timeline-scrubber-math'
import { volumeFromPointer } from '@marchen/player-ui/controls/volume-slider-math'
import {
  closePlayerSettingsPanel,
  getAvailablePlayerSettingsSections,
  initialPlayerSettingsPanelState,
  normalizePlayerSettingsSection,
  openPlayerSettingsPanel,
} from '@renderer/atoms/player-settings-state'
import { isIntentionalPointerMove } from '@renderer/components/modules/player/controls/controller-visibility-math'
import {
  electronPlayerCapabilities,
  webPlayerCapabilities,
} from '@renderer/services/player-runtime/platform/capabilities'
import { describe, expect, it, vi } from 'vitest'
import {
  getDanmakuAnimationTiming,
  getDanmakuInitialTransform,
  normalizeMeasuredMetrics,
  rebaseAnimationDuration,
  requiresDanmakuLayoutReset,
} from '../danmaku/dom-danmaku-renderer'

const placement: DanmakuPlacement = {
  item: { id: '1', time: 1, text: '弹幕', mode: 'scroll', color: '#fff' },
  lane: 2,
  laneSpan: 1,
  y: 72,
  width: 120,
  height: 36,
  duration: 8,
  playbackRate: 1,
  startDelay: 0.08,
}

describe('播放器 UI 回归', () => {
  it('滚动弹幕入 DOM 前已经定位到画面右侧和目标轨道', () => {
    expect(getDanmakuInitialTransform(placement, 1280)).toBe('translate3d(1280px, 72px, 0)')
    expect(getDanmakuAnimationTiming(placement).fill).toBe('both')
  })

  it('固定弹幕入 DOM 前已经水平居中', () => {
    expect(
      getDanmakuInitialTransform({ ...placement, item: { ...placement.item, mode: 'top' } }, 1280),
    ).toBe('translate3d(580px, 72px, 0)')
  })

  it('dom 测量失败时使用不缩小包围盒的保守尺寸', () => {
    expect(normalizeMeasuredMetrics({ width: 0, height: 0 }, '四个文字', 20)).toEqual({
      width: 80,
      height: 27,
    })
  })

  it('renderer 保持批量测量与核心生命周期同步边界', () => {
    const rendererSource = readFileSync(
      new URL('../danmaku/dom-danmaku-renderer.ts', import.meta.url),
      'utf8',
    )
    expect(rendererSource).toContain('this.measureCandidates(items)')
    expect(rendererSource).toContain('this.engine.pauseItem(id)')
    expect(rendererSource).toContain('this.engine.resumeItem(id)')
    expect(rendererSource).toContain('this.engine.completeItem(id)')
    expect(rendererSource).toContain('this.engine.cancelItem(id)')
    expect(rendererSource).not.toContain('measureCanvas')
  })

  it('常规弹幕设置连续更新，只有显示开关和轨道间距触发重建', () => {
    const base = {
      enabled: true,
      duration: 8,
      fontSize: 26,
      displayArea: 0.5,
      maxOnScreen: 80,
      hoverPause: true,
    }
    expect(requiresDanmakuLayoutReset(base, { ...base, maxOnScreen: 40 })).toBe(false)
    expect(requiresDanmakuLayoutReset(base, { ...base, hoverPause: false })).toBe(false)
    expect(requiresDanmakuLayoutReset(base, { ...base, fontSize: 36 })).toBe(false)
    expect(requiresDanmakuLayoutReset(base, { ...base, duration: 12 })).toBe(false)
    expect(requiresDanmakuLayoutReset(base, { ...base, displayArea: 0.75 })).toBe(false)
    expect(requiresDanmakuLayoutReset(base, { ...base, enabled: false })).toBe(true)
    expect(requiresDanmakuLayoutReset(base, { ...base, laneGap: 20 })).toBe(true)
  })

  it('wAAPI 持续时间重基准保留当前运动进度和待入屏延迟', () => {
    const updateTiming = vi.fn()
    const running = {
      currentTime: 4_080,
      effect: { getTiming: () => ({ delay: 80 }), updateTiming },
    } as unknown as Animation
    expect(rebaseAnimationDuration(running, 8, 12)).toBe(true)
    expect(running.currentTime).toBe(6_080)
    expect(updateTiming).toHaveBeenCalledWith({ duration: 12_000 })

    const pending = {
      currentTime: 40,
      effect: { getTiming: () => ({ delay: 80 }), updateTiming: vi.fn() },
    } as unknown as Animation
    rebaseAnimationDuration(pending, 8, 12)
    expect(pending.currentTime).toBe(40)
  })

  it('控制器位置变化不进入弹幕 renderer 配置订阅', () => {
    const contextSource = readFileSync(new URL('../danmaku/context.tsx', import.meta.url), 'utf8')
    expect(contextSource).not.toContain('}, [settings])')
    expect(contextSource).not.toContain('settings.controllerPosition')
    // 同屏上限固定为常量，不再从设置读取
    expect(contextSource).toContain('maxOnScreen: DANMAKU_MAX_ON_SCREEN')
    expect(contextSource).not.toContain('danmakuMaxOnScreen')
    expect(contextSource).not.toContain('enableDanmakuHoverPause')
  })

  it('控制器空白区域可以拖动，交互控件不会触发拖动', () => {
    expect(canStartControllerDrag({ closest: () => null } as unknown as EventTarget)).toBe(true)
    expect(canStartControllerDrag({ closest: () => ({}) } as unknown as EventTarget)).toBe(false)
  })

  it('音量拖动按指针位置计算并稳定限制在合法范围', () => {
    expect(volumeFromPointer(150, 100, 100)).toBe(0.5)
    expect(volumeFromPointer(50, 100, 100)).toBe(0)
    expect(volumeFromPointer(250, 100, 100)).toBe(1)
    expect(volumeFromPointer(150, 100, 0)).toBe(0)
  })

  it('控制栏自动隐藏忽略锚点 3px 内的指针抖动', () => {
    expect(isIntentionalPointerMove(null, { x: 10, y: 10 })).toBe(true)
    expect(isIntentionalPointerMove({ x: 10, y: 10 }, { x: 12, y: 11 })).toBe(false)
    // 来回抖动始终贴近锚点，不因路程累加而触发
    expect(isIntentionalPointerMove({ x: 10, y: 10 }, { x: 8, y: 10 })).toBe(false)
    expect(isIntentionalPointerMove({ x: 10, y: 10 }, { x: 13, y: 10 })).toBe(true)
    expect(isIntentionalPointerMove({ x: 10, y: 10 }, { x: 12, y: 12.5 })).toBe(true)
  })

  it('进度条预览框不超出控制栏，小三角指向指针位置', () => {
    // 中间位置：以指针为中心，小三角居中
    expect(placePreviewBubble(200, 100, -50, 450)).toEqual({ center: 200, caretOffset: 0 })
    // 靠左：预览框贴住控制栏左边界，小三角向左偏指向指针
    expect(placePreviewBubble(0, 100, -50, 450)).toEqual({ center: 0, caretOffset: 0 })
    expect(placePreviewBubble(-40, 100, -50, 450)).toEqual({ center: 0, caretOffset: -40 })
    // 靠右：贴住右边界
    expect(placePreviewBubble(440, 100, -50, 450)).toEqual({ center: 400, caretOffset: 40 })
    // 小三角不越过圆角
    expect(placePreviewBubble(-50, 100, -50, 450).caretOffset).toBe(-42)
    // 可用区域比预览框还窄时居中
    expect(placePreviewBubble(10, 300, 0, 200)).toEqual({ center: 100, caretOffset: -90 })
  })

  it('时间轴悬停时间按指针位置计算并限制在视频时长内', () => {
    expect(timelineTimeFromPointer(150, 100, 200, 120)).toBe(30)
    expect(timelineTimeFromPointer(50, 100, 200, 120)).toBe(0)
    expect(timelineTimeFromPointer(350, 100, 200, 120)).toBe(120)
    expect(timelineTimeFromPointer(150, 100, 0, 120)).toBe(0)
  })

  it.each(['\n', '\r\n'])(
    '回放只隔离弹幕运动层，其余播放器界面完整录制（换行 %j）',
    (lineEnding) => {
      const shellSource = readFileSync(
        new URL('../../../components/modules/player/shell/PlayerShell.tsx', import.meta.url),
        'utf8',
      )
      const danmakuSource = readFileSync(
        new URL('../danmaku/NativeDanmakuSurface.tsx', import.meta.url),
        'utf8',
      )
      const timelineSource = readFileSync(
        new URL(
          '../../../../../../packages/player-ui/src/controls/TimelineScrubber.tsx',
          import.meta.url,
        ),
        'utf8',
      )

      // Windows checkout 可能使用 CRLF；属性边界不应依赖操作系统换行符。
      const shell = shellSource.replace(/\r?\n/g, lineEnding)
      expect(shell.match(/data-telemetry-replay-block/g)).toHaveLength(1)
      const block = shell.indexOf('data-telemetry-replay-block')
      expect(block).toBeGreaterThan(shell.indexOf('data-player-danmaku-surface'))
      expect(block).toBeLessThan(shell.indexOf('export const InteractionSurface'))
      expect(danmakuSource).toContain('data-telemetry-replay-block')
      expect(timelineSource).not.toContain('data-telemetry-replay-block')
    },
  )

  it('统一设置面板打开目标标签，关闭时保留标签供下次恢复', () => {
    const opened = openPlayerSettingsPanel(initialPlayerSettingsPanelState, 'subtitle')
    expect(opened).toEqual({ open: true, section: 'subtitle' })
    expect(closePlayerSettingsPanel(opened)).toEqual({ open: false, section: 'subtitle' })
  })

  it('设置标签由平台能力过滤，不可用目标稳定回退到播放', () => {
    expect(getAvailablePlayerSettingsSections(electronPlayerCapabilities)).toEqual([
      'playback',
      'danmaku',
      'subtitle',
      'playlist',
    ])
    expect(getAvailablePlayerSettingsSections(webPlayerCapabilities)).toEqual([
      'playback',
      'danmaku',
      'subtitle',
      'playlist',
    ])
    expect(normalizePlayerSettingsSection('playlist', webPlayerCapabilities)).toBe('playlist')

    const minimalCapabilities = {
      ...webPlayerCapabilities,
      externalSubtitle: false,
      embeddedSubtitle: false,
      playlist: false,
      domFullscreen: false,
    }
    expect(getAvailablePlayerSettingsSections(minimalCapabilities)).toEqual(['playback', 'danmaku'])
    expect(normalizePlayerSettingsSection('subtitle', minimalCapabilities)).toBe('playback')
  })

  it('播放器设置只保留 backdrop-filter 技术降级，不响应减少透明度偏好', () => {
    const playerCss =
      readFileSync(
        new URL('../../../../../../packages/player-ui/src/player.css', import.meta.url),
        'utf8',
      ) + readFileSync(new URL('../../../styles/player.css', import.meta.url), 'utf8')
    expect(playerCss).not.toContain('prefers-reduced-transparency')
    expect(playerCss).toContain('@supports not (backdrop-filter: blur(1px))')
    expect(playerCss).toContain('@utility player-glass')
  })

  it('设置侧栏只有根表面使用单层背景模糊', () => {
    const panelSource = readFileSync(
      new URL(
        '../../../components/modules/player/setting/PlayerSettingsPanel.tsx',
        import.meta.url,
      ),
      'utf8',
    )
    expect(panelSource.match(/player-glass/g)).toHaveLength(1)
    expect(panelSource).not.toMatch(/backdrop-(blur|saturate)/)
    expect(panelSource.match(/no-drag-region/g)?.length).toBeGreaterThanOrEqual(4)

    const windowChromeSource = readFileSync(
      new URL('../../../components/modules/player/shell/PlayerWindowChrome.tsx', import.meta.url),
      'utf8',
    )
    expect(windowChromeSource).toContain(
      "right: settingsPanelOpen ? 'var(--player-settings-width)' : 0",
    )
  })

  it('播放列表的长文件名不会撑开侧栏内容宽度', () => {
    const playlistSource = readFileSync(
      new URL(
        '../../../components/modules/player/setting/items/playList/PlayList.tsx',
        import.meta.url,
      ),
      'utf8',
    )
    expect(playlistSource).toContain('max-w-full min-w-0 space-y-5 overflow-hidden')
    // 文件名常无空格，需允许任意位置断行并限制两行，避免撑开或无限增高
    expect(playlistSource).toContain('line-clamp-2 leading-5 [overflow-wrap:anywhere]')
    expect(playlistSource).toContain('<span className="min-w-0 flex-1">')
    expect(playlistSource).toContain('shrink-0 text-xs')
  })
})
