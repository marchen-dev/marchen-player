import type { ScreenshotCardState } from '@renderer/services/player-runtime/screenshot'
import type { ScreenshotComposeOptions } from '@renderer/services/player-runtime/screenshot/types'
import { Dialog, DialogContent, DialogTitle } from '@renderer/components/ui/dialog'
import { cn } from '@renderer/lib/utils'
import { usePlayerPortalContainer, usePlayerRuntime } from '@renderer/services/player-runtime'
import { screenshotSession } from '@renderer/services/player-runtime/screenshot'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ActionButton } from './buttons'
import { useActionFlash } from './use-action-flash'

type ToggleKey = keyof ScreenshotComposeOptions

const isAvailable = (state: ScreenshotCardState, key: ToggleKey) =>
  key === 'cropLetterbox' ? state.available.letterbox : state.available[key]

const toggleIcon = (key: ToggleKey, on: boolean) => {
  if (key === 'danmaku')
    return on ? 'icon-[mingcute--danmaku-on-line]' : 'icon-[mingcute--danmaku-off-line]'
  if (key === 'subtitle') return 'icon-[mingcute--subtitle-line]'
  return 'icon-[mingcute--aspect-ratio-line]'
}

const TOGGLES: readonly ToggleKey[] = ['danmaku', 'subtitle', 'cropLetterbox']


/**
 * 打开弹窗时暂停正在播放的视频；关闭时只恢复由弹窗暂停的播放，
 * 用户原本就暂停着的视频保持暂停。
 */
const usePauseWhileOpen = (open: boolean) => {
  const runtime = usePlayerRuntime()
  const pausedByPreviewRef = useRef(false)
  useEffect(() => {
    if (!open) return
    if (runtime.state.status === 'playing') {
      runtime.commands.pause()
      pausedByPreviewRef.current = true
    }
    return () => {
      if (!pausedByPreviewRef.current) return
      pausedByPreviewRef.current = false
      void runtime.commands.play()
    }
  }, [open, runtime])
}

/**
 * 截图预览弹窗：大图显示当前合成结果，底部切换弹幕 / 字幕 / 裁剪黑边，以及保存、复制。
 *
 * 打开期间视频暂停，卡片暂停计时，播放器快捷键不响应（由控制层根据 previewOpen 解绑）；
 * Esc 只关闭弹窗。弹窗挂在播放器容器里，全屏时同样可见。
 */
export const ScreenshotPreviewDialog = ({
  state,
  saved,
  onSave,
}: {
  state: ScreenshotCardState
  /** 保存成功，按钮短暂显示 ✓（与卡片共用同一次保存的反馈） */
  saved: boolean
  onSave: () => void
}) => {
  const { t } = useTranslation('player')
  const container = usePlayerPortalContainer()
  usePauseWhileOpen(state.previewOpen)

  // 复制只闪 ✓，弹窗不关闭，便于继续调整后再复制
  const [copied, copy] = useActionFlash(() => screenshotSession.copy('manual'))

  // 开关只影响这一张截图，不写回设置里的全局偏好（偏好只决定每次截图的默认值）
  const setOption = (key: ToggleKey, value: boolean) => {
    captureFeatureUsed('screenshot', 'toggle', `${key}:${value}`)
    screenshotSession.setOption(key, value)
  }

  return (
    <Dialog
      open={state.previewOpen}
      onOpenChange={(open) => screenshotSession.setPreviewOpen(open)}
    >
      <DialogContent
        container={container}
        aria-describedby={undefined}
        // 用鼠标打开时不把焦点放到第一个开关上，避免出现像"选中"一样的焦点环
        onOpenAutoFocus={(event) => event.preventDefault()}
        // 弹窗内的点击不能冒泡到画面上触发播放 / 暂停
        onClick={(event) => event.stopPropagation()}
        onDoubleClick={(event) => event.stopPropagation()}
        className={cn(
          'w-[min(960px,calc(100%-4rem))] max-w-none gap-0 overflow-hidden rounded-2xl p-0',
          'bg-player-popover player-glass border-white/11 text-white',
          // 共用组件自带的关闭按钮改成与卡片一致的深色毛玻璃小圆钮
          '[&>button:last-child]:top-3 [&>button:last-child]:right-3 [&>button:last-child]:flex [&>button:last-child]:size-7 [&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:rounded-full [&>button:last-child]:border [&>button:last-child]:border-white/11 [&>button:last-child]:bg-black/45 [&>button:last-child]:text-white/85 [&>button:last-child]:opacity-100 [&>button:last-child]:backdrop-blur-md [&>button:last-child]:hover:text-white',
        )}
      >
        <DialogTitle className="sr-only">{t('screenshot.previewTitle')}</DialogTitle>
        <div className="flex max-h-[70vh] min-h-48 items-center justify-center bg-black">
          {state.imageUrl ? (
            <img
              src={state.imageUrl}
              alt=""
              draggable={false}
              className="block max-h-[70vh] w-full object-contain"
            />
          ) : (
            <i className="icon-[mingcute--loading-line] animate-spin text-2xl text-white/60" />
          )}
        </div>
        <div className="flex items-center justify-between gap-4 px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-1">
            {TOGGLES.filter((key) => isAvailable(state, key)).map((key) => {
              const on = state.options[key]
              // 与控制栏的弹幕开关一致：透明底；打开时浅底、文字变亮，关闭时变暗
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={on}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-sm transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-[var(--player-focus)] focus-visible:outline-none',
                    on
                      ? 'bg-white/12 text-[var(--player-fg)] hover:bg-white/16'
                      : 'text-[var(--player-fg-muted)] opacity-70 hover:bg-white/10 hover:opacity-100',
                  )}
                  onClick={() => setOption(key, !on)}
                >
                  <i className={cn(toggleIcon(key, on), 'text-base')} aria-hidden />
                  {t(`screenshot.toggles.${key}`)}
                </button>
              )
            })}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ActionButton
              icon="icon-[mingcute--download-2-line]"
              className="min-w-24"
              done={saved}
              disabled={state.status !== 'ready' || state.saving}
              onClick={onSave}
            >
              {t('screenshot.save')}
            </ActionButton>
            <ActionButton
              icon="icon-[mingcute--copy-2-line]"
              className="min-w-24"
              done={copied}
              disabled={state.status === 'failed'}
              onClick={copy}
            >
              {t('screenshot.copy')}
            </ActionButton>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
