import type { DanmakuOptions } from '@marchen-dev/player/danmaku'
import { createDanmakuRenderer } from '@marchen-dev/player/danmaku'
import { playerToast } from '@renderer/atoms/player-toast'
import { t } from '@renderer/lib/i18n'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { DanmakuHoverToolbar } from './hover-toolbar'

export type Renderer = ReturnType<typeof createRenderer>

export function createRenderer(
  container: HTMLElement,
  clock: () => number,
  config: DanmakuOptions,
  onBlock: (text: string) => void,
) {
  let disposed = false
  let original = ''
  const renderer = createDanmakuRenderer({
    container,
    clock,
    config,
    onHit(event) {
      if (event.type === 'leave') toolbar.release(event.id)
      if (event.type === 'move') toolbar.track(event.id, event.clientX)
      if (event.type === 'enter') {
        const node = renderer.getNode(event.id)
        original = event.text
        if (node)
          toolbar.attach(
            event.id,
            node,
            event.clientX,
            event.displayText === original ? null : original,
          )
      }
    },
    onError(operation, error) {
      const budget =
        error instanceof Error && 'code' in error && error.code === 'danmaku_restore_budget'
      reportOperationalError(
        'player',
        operation,
        Object.assign(new Error('弹幕跳转恢复失败，已回退至正常调度', { cause: error }), {
          code: budget ? 'danmaku_restore_budget' : 'danmaku_restore_failed',
        }),
        true,
      )
    },
  })
  const toolbar = new DanmakuHoverToolbar(container, {
    onCopy: () => copyText(original),
    onBlock: () => onBlock(original),
    onLeave: () => toolbar.hide(),
  })
  renderer.setHoverTarget(toolbar.element)
  return {
    renderer,
    dispose() {
      if (disposed) return
      disposed = true
      renderer.dispose()
      toolbar.dispose()
    },
  }
  function copyText(text: string): void {
    void (navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('剪贴板不可用'))).then(
      () => {
        captureFeatureUsed('danmaku_copy', 'success')
        if (!disposed)
          playerToast.push({ key: 'copy', kind: 'success', message: t('danmaku:hover.copied') })
      },
      () => {
        if (!disposed) {
          captureFeatureUsed('danmaku_copy', 'failed')
          playerToast.push({ key: 'copy', kind: 'error', message: t('danmaku:hover.copyFailed') })
        }
      },
    )
  }
}
