interface DragOptions {
  surface: HTMLElement
  down: PointerEvent
  onDrag: () => void
  move: (position: { x: number; y: number }) => void
}

const blocked = () => document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')

// 只在画面按下时捕获指针。浮层与画面是兄弟节点，按钮、滑块、通知不会进入这里。
export function beginWindowDrag({ surface, down, onDrag, move }: DragOptions) {
  if (down.pointerType !== 'mouse' || down.button !== 0 || !down.isPrimary || blocked()) return
  const { pointerId, screenX, screenY } = down
  // 窗口本身也在移动，不能用 clientX/Y 计算位移。
  const offsetX = screenX - window.screenX
  const offsetY = screenY - window.screenY
  const controller = new AbortController()
  const { signal } = controller
  let dragging = false
  let frame: number | undefined
  let latest = down

  const flush = () => {
    frame = undefined
    if (blocked()) return cancel()
    move({ x: Math.round(latest.screenX - offsetX), y: Math.round(latest.screenY - offsetY) })
  }
  const track = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return
    if (!(event.buttons & 1)) return cancel()
    if (!dragging) {
      if (Math.hypot(event.screenX - screenX, event.screenY - screenY) < 5) return
      dragging = true
      onDrag()
    }
    latest = event
    if (frame === undefined) frame = requestAnimationFrame(flush)
  }
  const finish = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return
    // 松开时窗口可能已经移动，只补发还没绘制的最后一次 move。
    if (event.type === 'pointerup' && frame !== undefined) {
      cancelAnimationFrame(frame)
      flush()
    }
    cancel()
  }
  function cancel() {
    if (signal.aborted) return
    controller.abort()
    if (frame !== undefined) cancelAnimationFrame(frame)
    if (surface.hasPointerCapture(pointerId)) surface.releasePointerCapture(pointerId)
  }

  surface.setPointerCapture(pointerId)
  surface.addEventListener('pointermove', track, { signal })
  surface.addEventListener('pointerup', finish, { signal })
  surface.addEventListener('pointercancel', finish, { signal })
  surface.addEventListener('lostpointercapture', finish, { signal })
  window.addEventListener('blur', cancel, { signal })
  return cancel
}
