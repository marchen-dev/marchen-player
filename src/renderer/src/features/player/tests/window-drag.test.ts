import { beginWindowDrag } from '@renderer/components/modules/player/shell/window-drag'
import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => vi.unstubAllGlobals())

function setup() {
  const surface = Object.assign(new EventTarget(), {
    setPointerCapture: vi.fn(),
    hasPointerCapture: () => true,
    releasePointerCapture: vi.fn(),
  })
  const win = Object.assign(new EventTarget(), { screenX: -500, screenY: 50 })
  const dialog = vi.fn().mockReturnValue(null)
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', { querySelector: dialog })
  const frames = new Map<number, FrameRequestCallback>()
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => frames.set(1, fn).size)
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  const emit = (type: string, dx = 0) => {
    const event = Object.assign(new Event(type), {
      screenX: -300 + dx,
      screenY: 100,
      pointerId: 1,
      buttons: 1,
    })
    surface.dispatchEvent(event)
  }
  const move = vi.fn()
  const onDrag = vi.fn()
  const start = (button = 0) =>
    beginWindowDrag({
      surface: surface as unknown as HTMLElement,
      down: {
        pointerId: 1,
        button,
        pointerType: 'mouse',
        isPrimary: true,
        screenX: -300,
        screenY: 100,
      } as PointerEvent,
      move,
      onDrag,
    })
  return { surface, win, dialog, frames, emit, move, onDrag, start }
}

it('小幅抖动保留点击，拖动合并到一帧，松开时不重复计算窗口位移', () => {
  const { start, emit, onDrag, move, frames, win } = setup()
  start()
  emit('pointermove', 4)
  expect(onDrag).not.toHaveBeenCalled()
  emit('pointermove', 5)
  emit('pointermove', 20)
  expect(onDrag).toHaveBeenCalledTimes(1)
  expect(move).not.toHaveBeenCalled()
  frames.get(1)?.(0)
  win.screenX += 20
  emit('pointerup', 40)
  expect(move.mock.calls).toEqual([[{ x: -480, y: 50 }]])
})

it('快速拖动在松开前补发最后一次位移', () => {
  const { start, emit, move, frames } = setup()
  start()
  emit('pointermove', 15)
  emit('pointerup', 15)
  expect(move).toHaveBeenCalledWith({ x: -485, y: 50 })
  expect(frames.size).toBe(0)
})

it.each(['blur', 'pointercancel', 'lostpointercapture', 'dialog', 'cleanup'])(
  '%s 会中止拖动并丢弃待处理位移',
  (type) => {
    const { start, emit, move, frames, dialog, win, surface } = setup()
    const stop = start()
    emit('pointermove', 12)
    if (type === 'blur') win.dispatchEvent(new Event('blur'))
    else if (type === 'dialog') {
      dialog.mockReturnValue({})
      frames.get(1)?.(0)
    } else if (type === 'cleanup') stop?.()
    else emit(type)
    emit('pointermove', 50)
    emit('pointerup', 50)
    expect(move).not.toHaveBeenCalled()
    expect(surface.releasePointerCapture).toHaveBeenCalledOnce()
  },
)

it('右键和已有弹窗不抢占指针', () => {
  const { start, surface, dialog } = setup()
  start(2)
  dialog.mockReturnValue({})
  start()
  expect(surface.setPointerCapture).not.toHaveBeenCalled()
})

it('上次拖动的延迟取消不会释放新手势复用的指针', () => {
  const { start, emit, move, surface } = setup()
  const cancelFirst = start()
  emit('pointermove', 10)
  emit('pointerup', 10)
  start()
  emit('pointermove', 25)
  cancelFirst?.()
  expect(surface.releasePointerCapture).toHaveBeenCalledTimes(1)
  emit('pointerup', 25)
  expect(move).toHaveBeenLastCalledWith({ x: -475, y: 50 })
})
