import { GlassFilter } from '@marchen-dev/player-ui'
import { playerSettingsPanelAtom } from '@renderer/atoms/player'
import { useWindowFullscreen, useWindowState, WindowState } from '@renderer/atoms/window'
import { ipcClient } from '@renderer/lib/client'
import { cn, isMac, isWeb, isWindows } from '@renderer/lib/utils'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useAtomValue } from 'jotai'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

const setMacWindowButtonsVisible = (visible: boolean) => {
  if (isWeb || !isMac) return
  void ipcClient?.app
    .windowAction({ action: visible ? 'show-title-bar' : 'hidden-title-bar' })
    .catch((error) => reportOperationalError('player', 'window_buttons.visibility', error))
}

/** 右上角截图按钮需要的能力；加载界面等没有画面的场景不传，按钮不显示 */
export interface PlayerChromeScreenshot {
  ready: boolean
  take: (trigger: 'shortcut' | 'button') => void
}

export const PlayerWindowChrome = ({
  onClose,
  visible = true,
  onHoverChange,
  screenshot,
}: {
  onClose: () => void
  visible?: boolean
  onHoverChange?: (hovered: boolean) => void
  screenshot?: PlayerChromeScreenshot
}) => {
  const { t } = useTranslation(['player', 'common', 'app'])
  const fullscreen = useWindowFullscreen()
  const windowState = useWindowState()
  const settingsPanelOpen = useAtomValue(playerSettingsPanelAtom).open

  // 侧栏打开时隐藏窗口按钮，避免跟随顶部拖动区左移到画面中间
  const windowButtonsVisible = !isWeb && !fullscreen && isWindows && !settingsPanelOpen
  // 桌面窗口模式下顶部第一行留给系统按钮（macOS 红绿灯 / Windows 自绘窗口按钮），
  // 「关闭」与「截图」统一排在第二行，左右对称；Linux 使用系统原生标题栏，不需要让位。
  // 不随侧栏开关变化，避免打开设置时按钮上下跳动。
  const belowWindowButtons = !isWeb && !fullscreen && (isMac || isWindows)

  // 全屏时必须保留系统红绿灯，由 macOS 在顶部悬停时展示退出入口；窗口模式才跟随控制栏。
  useEffect(() => {
    setMacWindowButtonsVisible(fullscreen || visible)
  }, [visible, fullscreen])

  // 退出播放或切换加载界面时恢复，避免普通页面留下隐藏的窗口按钮。
  useEffect(() => () => setMacWindowButtonsVisible(true), [])

  return (
    <header
      data-player-window-chrome
      inert={!visible}
      aria-hidden={!visible}
      onPointerEnter={() => onHoverChange?.(true)}
      onPointerLeave={() => onHoverChange?.(false)}
      style={{ right: settingsPanelOpen ? 'var(--player-settings-width)' : 0 }}
      className={cn(
        'pointer-events-none absolute top-0 left-0 z-40 h-20 transition-opacity duration-200 motion-reduce:transition-none',
        visible ? 'opacity-100' : 'opacity-0',
        !isWeb && !fullscreen && visible && 'drag-region',
        'px-4 text-white/70',
      )}
    >
      <button
        type="button"
        aria-label={t('shell.closePlayback')}
        className={cn(
          'no-drag-region bg-player-button player-glass pointer-events-auto absolute flex h-8 cursor-default items-center gap-1 rounded-xl border border-white/12 px-2 text-xs font-semibold text-white/95 shadow-sm transition-colors',
          'hover:text-white hover:brightness-125 focus-visible:ring-2 focus-visible:ring-[var(--player-focus)] focus-visible:outline-none',
          belowWindowButtons ? 'top-9 left-2' : 'top-4 left-4',
        )}
        onClick={onClose}
      >
        <GlassFilter variant="button" />
        <i className="icon-[mingcute--close-line] text-base" aria-hidden />
        <span>{t('common:action.close')}</span>
      </button>

      {/* 截图与左上角「关闭」对称：同样的毛玻璃胶囊，随控制栏一起显示和隐藏 */}
      {screenshot && (
        <button
          type="button"
          aria-label={t('controls.screenshot')}
          title={t('controls.screenshot')}
          aria-keyshortcuts="S"
          disabled={!screenshot.ready}
          className={cn(
            'no-drag-region bg-player-button player-glass pointer-events-auto absolute flex h-8 cursor-default items-center gap-1 rounded-xl border border-white/12 px-2 text-xs font-semibold text-white/95 shadow-sm transition-colors',
            'hover:text-white hover:brightness-125 focus-visible:ring-2 focus-visible:ring-[var(--player-focus)] focus-visible:outline-none',
            // seek 时立即禁用截图，只有持续缺帧 300ms 才置灰。恢复时不延迟。
            'disabled:pointer-events-none disabled:opacity-40 disabled:transition-opacity disabled:delay-300 disabled:duration-0',
            belowWindowButtons ? 'top-9 right-2' : 'top-4 right-4',
          )}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => screenshot.take('button')}
        >
          <GlassFilter variant="button" />
          <i className="icon-[mingcute--camera-2-line] text-base" aria-hidden />
          <span>{t('screenshot.button')}</span>
        </button>
      )}

      {/* 贴住窗口右上角：最大化时鼠标甩到屏幕角落仍能点中关闭 */}
      {windowButtonsVisible && (
        <div className="no-drag-region pointer-events-auto absolute top-0 right-0 flex items-start">
          <WindowButton
            label={t('app:titlebar.minimize')}
            icon="icon-[mingcute--minimize-line]"
            onClick={() => ipcClient?.app.windowAction({ action: 'minimize' })}
          />
          <WindowButton
            label={
              windowState === WindowState.MAXIMIZED
                ? t('app:titlebar.restore')
                : t('app:titlebar.maximize')
            }
            icon={
              windowState === WindowState.MAXIMIZED
                ? 'icon-[mingcute--restore-line]'
                : 'icon-[mingcute--square-line]'
            }
            onClick={() => ipcClient?.app.windowAction({ action: 'maximum' })}
          />
          <WindowButton
            label={t('common:action.close')}
            icon="icon-[mingcute--close-line]"
            danger
            onClick={() => ipcClient?.app.windowAction({ action: 'close' })}
          />
        </div>
      )}
    </header>
  )
}

const WindowButton = ({
  label,
  icon,
  danger,
  onClick,
}: {
  label: string
  icon: string
  danger?: boolean
  onClick: () => void
}) => (
  <button
    type="button"
    aria-label={label}
    className={cn(
      // 比主界面标题栏紧凑（40 × 28），给下方一行的「关闭」「截图」让出位置
      'no-drag-region pointer-events-auto flex h-7 w-10 items-center justify-center text-sm text-white/75 transition-colors hover:bg-white/10 hover:text-white',
      danger && 'hover:bg-red-500',
    )}
    onClick={onClick}
  >
    <i className={icon} aria-hidden />
  </button>
)
