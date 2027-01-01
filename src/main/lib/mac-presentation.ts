import type { CommandLine } from 'electron'

const feature = 'VSyncAlignedPresentation'

/**
 * macOS 下视频和滚动弹幕独立更新。Electron 45 默认可能在同一次刷新中
 * 提交两帧，下一次刷新又没有新画面。让 Chromium 在 VSync 回调里提交
 * Core Animation 图层，避免改动媒体时钟或回写弹幕进度。
 */
export function configureMacPresentation(
  commandLine: Pick<CommandLine, 'getSwitchValue' | 'appendSwitch'>,
  platform: NodeJS.Platform,
) {
  if (platform !== 'darwin') return
  const enabled = commandLine.getSwitchValue('enable-features')
  const disabled = commandLine.getSwitchValue('disable-features')
  // 保留命令行的显式选择，包括带试验组或参数的特性。
  const specified = [enabled, disabled].some((list) =>
    list
      .split(',')
      .some((entry) => entry.trim().replace(/^\*/, '').split(/[<:]/, 1)[0] === feature),
  )
  if (!specified)
    commandLine.appendSwitch('enable-features', enabled ? `${enabled},${feature}` : feature)
}
