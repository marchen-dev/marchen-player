import type { MouseEvent, PointerEvent } from 'react'
import { playerSettingsPanelAtom } from '@renderer/atoms/player'
import { useWindowState, WindowState } from '@renderer/atoms/window'
import { ipcClient } from '@renderer/lib/client'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useAtomValue } from 'jotai'
import { useCallback, useEffect, useRef } from 'react'
import { beginWindowDrag } from './window-drag'

/** 单击等待第二下的时长；略短于系统双击间隔，兼顾响应速度与双击识别 */
const SINGLE_CLICK_DELAY = 250
/** 窗口可能先收到 focus，再收到激活它的鼠标按下事件 */
const FOCUS_CLICK_GUARD_MS = 100

interface SurfaceClickGesturesOptions {
  dragEnabled: boolean
  /** 是否启用单击切换播放；关闭时单击不做任何事，双击照常 */
  clickEnabled: boolean
  onClick: () => void
  onDoubleClick: () => void
}

/**
 * 画面层的单击 / 双击手势。
 *
 * 双击会先派发两次 click，若单击立即切换播放，双击全屏时画面会先停再走。
 * 因此单击延后执行，在等待期内出现第二下就取消，交给双击处理。
 */
export const useSurfaceClickGestures = ({
  clickEnabled,
  dragEnabled,
  onClick,
  onDoubleClick,
}: SurfaceClickGesturesOptions) => {
  const settingsOpen = useAtomValue(playerSettingsPanelAtom).open
  const windowState = useWindowState()
  const canDrag = !!ipcClient && dragEnabled && !settingsOpen && windowState === WindowState.NORMAL
  const cancelDragRef = useRef<(() => void) | undefined>(undefined)
  const draggedRef = useRef(false)
  useEffect(() => {
    if (!canDrag) return
    return () => cancelDragRef.current?.()
  }, [canDrag])
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // 定时器触发时读取最新回调，避免闭包拿到旧的播放状态
  const onClickRef = useRef(onClick)
  onClickRef.current = onClick

  const cancelPendingClick = useCallback(() => {
    if (timerRef.current === null) return
    clearTimeout(timerRef.current)
    timerRef.current = null
  }, [])

  useEffect(() => {
    if (!clickEnabled) cancelPendingClick()
  }, [cancelPendingClick, clickEnabled])

  const lastFocusAtRef = useRef(-Infinity)
  const focusClickRef = useRef(false)

  useEffect(() => {
    const handleFocus = () => {
      lastFocusAtRef.current = performance.now()
    }
    window.addEventListener('focus', handleFocus)
    window.addEventListener('blur', cancelPendingClick)
    return () => {
      window.removeEventListener('focus', handleFocus)
      window.removeEventListener('blur', cancelPendingClick)
      cancelPendingClick()
    }
  }, [cancelPendingClick])

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || !event.isPrimary) return
      cancelDragRef.current?.()
      draggedRef.current = false
      if (canDrag) {
        const cancelThisDrag = beginWindowDrag({
          surface: event.currentTarget,
          down: event.nativeEvent,
          onDrag() {
            draggedRef.current = true
            cancelPendingClick()
          },
          move(position) {
            void ipcClient?.app.movePlaybackWindow(position).catch((error) => {
              // IPC 错误可能在下一次拖动开始后才返回。
              cancelThisDrag?.()
              reportOperationalError('player', 'window.move', error)
            })
          },
        })
        cancelDragRef.current = cancelThisDrag
      }
      // 在按下时判断，避免松开时窗口已经聚焦，或长按超过保护时间。
      focusClickRef.current =
        !document.hasFocus() || performance.now() - lastFocusAtRef.current < FOCUS_CLICK_GUARD_MS
    },
    [canDrag, cancelPendingClick],
  )

  const handleClick = useCallback(
    (event: MouseEvent) => {
      cancelPendingClick()
      const activating = focusClickRef.current
      focusClickRef.current = false
      if ((draggedRef.current || activating) && event.detail > 0) return
      // detail > 1 是连击中的后续点击，属于双击，不再安排单击
      if (!clickEnabled || event.button !== 0 || event.detail > 1) return
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        onClickRef.current()
      }, SINGLE_CLICK_DELAY)
    },
    [cancelPendingClick, clickEnabled],
  )

  const handleDoubleClick = useCallback(() => {
    cancelPendingClick()
    if (!draggedRef.current) onDoubleClick()
  }, [cancelPendingClick, onDoubleClick])

  return {
    onPointerDown: handlePointerDown,
    onClick: handleClick,
    onDoubleClick: handleDoubleClick,
  }
}
