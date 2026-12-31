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

function setup() {
  let bounds = start
  const state = { fullscreen: false, maximized: false, minimized: false }
  const win = Object.assign(new EventEmitter(), {
    webContents: new EventEmitter(),
    isDestroyed: () => false,
    isFullScreen: () => state.fullscreen,
    isMaximized: () => state.maximized,
    isMinimized: () => state.minimized,
    getMinimumSize: () => [800, 650],
    getBounds: () => bounds,
    getContentBounds: () => bounds,
    setMinimumSize: vi.fn(),
    setAspectRatio: vi.fn(),
    setBounds: vi.fn((next: typeof start) => {
      bounds = next
    }),
  })
  const update = createPlaybackSize(win as unknown as BrowserWindow, () => area)
  return { win, update, state }
}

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
