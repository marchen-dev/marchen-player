import {
  isControllerNavigationKey,
  isPointerInsideWindow,
  resolveControllerVisibilityMode,
} from '@renderer/components/modules/player/controls/controller-visibility-math'
import { describe, expect, it } from 'vitest'

describe('控制栏离窗显隐', () => {
  it('顶部黑边和原生拖动区内的 leave 坐标仍在窗口中，边缘外才算离窗', () => {
    for (const point of [
      { x: 400, y: 20 },
      { x: 0, y: 0 },
      { x: 799, y: 79 },
    ]) {
      expect(isPointerInsideWindow(point, 800, 600)).toBe(true)
    }
    for (const point of [
      { x: -1, y: 20 },
      { x: 800, y: 20 },
      { x: 400, y: -1 },
      { x: 400, y: 600 },
    ]) {
      expect(isPointerInsideWindow(point, 800, 600)).toBe(false)
    }
  })
  it.each([true, false])('离窗时不受播放状态或遗留悬停锁影响（ended=%s）', (ended) => {
    expect(
      resolveControllerVisibilityMode({
        pointerInside: false,
        keepVisibleOutsideWindow: false,
        ended,
        locked: true,
      }),
    ).toBe('hidden')
  })

  it('在窗外结束拖动后立即隐藏', () => {
    const outside = { pointerInside: false, ended: false, locked: true }
    expect(resolveControllerVisibilityMode({ ...outside, keepVisibleOutsideWindow: true })).toBe(
      'visible',
    )
    expect(resolveControllerVisibilityMode({ ...outside, keepVisibleOutsideWindow: false })).toBe(
      'hidden',
    )
  })

  it('播放和暂停都自动隐藏，播完且没有自动切集时保持显示', () => {
    const inside = { pointerInside: true, keepVisibleOutsideWindow: false, locked: false }
    expect(resolveControllerVisibilityMode({ ...inside, ended: false })).toBe('auto')
    expect(resolveControllerVisibilityMode({ ...inside, ended: true })).toBe('visible')
  })

  it('窗内悬停以及窗外键盘焦点保护都会保持显示', () => {
    expect(
      resolveControllerVisibilityMode({
        pointerInside: true,
        keepVisibleOutsideWindow: false,
        locked: true,
        ended: false,
      }),
    ).toBe('visible')
    expect(
      resolveControllerVisibilityMode({
        pointerInside: false,
        keepVisibleOutsideWindow: true,
        locked: true,
        ended: false,
      }),
    ).toBe('visible')
  })
})

it('只有未被拦截的 Tab 导航唤起控件，播放、音量和系统快捷键都不续时', () => {
  const tab = { key: 'Tab', defaultPrevented: false, ctrlKey: false, altKey: false, metaKey: false }
  expect(isControllerNavigationKey(tab)).toBe(true)
  expect(isControllerNavigationKey({ ...tab, defaultPrevented: true })).toBe(false)
  expect(isControllerNavigationKey({ ...tab, ctrlKey: true })).toBe(false)
  for (const key of [
    ' ',
    'k',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    's',
    'm',
    'd',
    'f',
    'Shift',
  ])
    expect(isControllerNavigationKey({ ...tab, key })).toBe(false)
})
