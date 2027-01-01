import type { BrowserWindow } from 'electron'
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { createPlaybackSize, fitPlaybackBounds, movePlaybackWindowOnWindows } from './playback-size'

it('在 Windows 连续移动不累积分数缩放误差，手动调整后沿用新尺寸', () => {
  let bounds = { ...start }
  const win = {
    getBounds: () => bounds,
    setBounds: (next: typeof start) => {
      bounds = { ...next, width: next.width + 1, height: next.height + 2 }
    },
  } as BrowserWindow
  for (const size of [start, { width: 960, height: 540 }]) {
    bounds = { ...bounds, ...size }
    for (let x = 0; x < 60; x++) {
      movePlaybackWindowOnWindows(win, bounds, x, 50)
      expect(bounds).toEqual({ x, y: 50, width: size.width + 1, height: size.height + 2 })
    }
  }
})

const area = { x: 0, y: 30, width: 1920, height: 1050 }
const start = { x: 100, y: 100, width: 1400, height: 900 }

function setup(platform: NodeJS.Platform = 'darwin', initial = start) {
  let bounds = initial
  let minimum = [800, 650]
  const state = { fullscreen: false, maximized: false, minimized: false }
  const win = Object.assign(new EventEmitter(), {
    webContents: new EventEmitter(),
    isDestroyed: () => false,
    isFullScreen: () => state.fullscreen,
    isMaximized: () => state.maximized,
    isMinimized: () => state.minimized,
    getMinimumSize: () => minimum,
    getBounds: () => bounds,
    getContentBounds: () => bounds,
    setMinimumSize: vi.fn((width: number, height: number) => {
      minimum = [width, height]
    }),
    setAspectRatio: vi.fn(),
    setBounds: vi.fn((next: typeof start) => {
      bounds = next
    }),
  })
  const update = createPlaybackSize(win as unknown as BrowserWindow, () => area, platform)
  return { win, update, state }
}

describe('在 Windows 按内容区缩放播放窗口', () => {
  const portrait = { x: 500, y: 80, width: 540, height: 960 }
  it('横屏缩到最小高度仍保持比例，旋转后恢复手动宽度', () => {
    const { win, update, state } = setup('win32')
    update(16 / 9)
    const event = { preventDefault: vi.fn() }
    const proposed = { x: 92, y: 156, width: 1416, height: 208 }
    state.maximized = true
    win.emit('will-resize', event, proposed, { edge: 'bottom' })
    expect(event.preventDefault).not.toHaveBeenCalled()
    state.maximized = false
    win.emit('will-resize', event, proposed, { edge: 'bottom' })
    expect(win.getBounds()).toMatchObject({ width: 427, height: 240 })
    win.emit('resized')
    update(9 / 16)
    expect(win.getBounds()).toMatchObject({ width: 427, height: 759 })
    update(16 / 9)
    expect(win.getBounds()).toMatchObject({ width: 427, height: 240 })
  })

  it.each([
    'left',
    'right',
    'top',
    'bottom',
    'top-left',
    'top-right',
    'bottom-left',
    'bottom-right',
  ])('拖动 %s 扣除隐形边框并固定对侧', (edge) => {
    const { win, update } = setup('win32', portrait)
    update(9 / 16)
    expect(win.setAspectRatio).not.toHaveBeenCalled()
    expect(win.getBounds()).toEqual(portrait)
    const x = portrait.x - (edge.includes('left') ? 18 : 0)
    const y = portrait.y - (edge.includes('top') ? 32 : 0)
    const proposed = {
      x: x - 8,
      y,
      width: 556 + (edge === 'top' || edge === 'bottom' ? 0 : 18),
      height: 968 + (edge === 'left' || edge === 'right' ? 0 : 32),
    }
    const event = { preventDefault: vi.fn() }
    win.emit('will-resize', event, proposed, { edge })
    expect(event.preventDefault).toHaveBeenCalledOnce()
    expect(win.getBounds()).toEqual({ x, y, width: 558, height: 992 })
  })

  it('连续缩放不累积误差，松开后从新位置缩放，退出后恢复自由缩放', () => {
    const { win, update } = setup('win32', portrait)
    const event = { preventDefault: vi.fn() }
    const resize = (width: number) =>
      win.emit(
        'will-resize',
        event,
        { ...portrait, x: 492, width: width + 16, height: 968 },
        { edge: 'right' },
      )
    resize(450)
    expect(event.preventDefault).not.toHaveBeenCalled()
    update(9 / 16)
    for (let i = 0; i < 20; i++) resize(450)
    expect(win.getBounds()).toEqual({ ...portrait, width: 450, height: 800 })
    win.emit('resized')
    win.emit('will-resize', event, { x: 392, y: 80, width: 566, height: 808 }, { edge: 'left' })
    expect(win.getBounds()).toEqual({ x: 400, y: 80, width: 550, height: 978 })
    win.emit('resized')
    resize(200)
    expect(win.getBounds().width).toBe(400)
    resize(1000)
    expect(win.getBounds().height).toBe(area.height)
    update(0)
    event.preventDefault.mockClear()
    resize(440)
    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(win.getBounds()).toEqual(portrait)
  })
})

describe('播放窗口尺寸', () => {
  it('同一比例连播不跳动，退出时解除约束并恢复原窗口', () => {
    const { win, update } = setup()
    update(16 / 9)
    expect(win.getBounds()).toEqual({ x: 100, y: 156, width: 1400, height: 788 })
    expect(win.setAspectRatio).toHaveBeenLastCalledWith(16 / 9)
    update(1920 / 1080)
    expect(win.setBounds).toHaveBeenCalledTimes(1)
    update(2.39)
    expect(win.getBounds().height).toBe(586)
    update(0)
    expect(win.setAspectRatio).toHaveBeenLastCalledWith(0)
    expect(win.setMinimumSize).toHaveBeenLastCalledWith(800, 650)
    expect(win.getBounds()).toEqual(start)
  })
  it('竖屏不越界，旋转回来保留手动调整的宽度', () => {
    const { win, update } = setup()
    update(16 / 9)
    win.setBounds({ ...start, width: 960, height: 540 })
    update(9 / 16)
    expect(win.getBounds()).toMatchObject({ y: 30, width: 591, height: 1050 })
    update(16 / 9)
    expect(win.getBounds()).toEqual({ ...start, width: 960, height: 540 })
  })
  it('副屏负坐标和系统窗框按内容区适配', () => {
    const result = fitPlaybackBounds(
      start,
      { ...start, width: 1384, height: 860 },
      { x: -1280, y: 0, width: 1280, height: 800 },
      16 / 9,
      1384,
    )
    expect(result).toEqual({ x: -1280, y: 49, width: 1280, height: 751 })
  })
  it.each([
    ['fullscreen', 'leave-full-screen'],
    ['maximized', 'unmaximize'],
    ['minimized', 'restore'],
  ] as const)('%s 期间延后适配和退出恢复', (flag, event) => {
    const { win, update, state } = setup()
    state[flag] = true
    update(16 / 9)
    update(2.39)
    expect(win.setBounds).not.toHaveBeenCalled()
    state[flag] = false
    win.emit(event)
    expect(win.getBounds().height).toBe(586)
    state[flag] = true
    update(0)
    expect(win.getBounds().height).toBe(586)
    state[flag] = false
    win.emit(event)
    expect(win.getBounds()).toEqual(start)
  })
  it('忽略异常比例，重新加载主页面时清除比例约束', () => {
    const { win, update } = setup()
    for (const ratio of [NaN, -1, Infinity, 101]) update(ratio)
    expect(win.setBounds).not.toHaveBeenCalled()
    update(2)
    win.webContents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true })
    expect(win.getBounds().height).toBe(700)
    win.webContents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
    expect(win.getBounds()).toEqual(start)
  })
})
