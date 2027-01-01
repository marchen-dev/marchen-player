import { expect, it, vi } from 'vitest'
import { configureMacPresentation } from './mac-presentation'

function setup(enabled = '', disabled = '') {
  return {
    getSwitchValue: (name: string) => (name === 'enable-features' ? enabled : disabled),
    appendSwitch: vi.fn(),
  }
}

it('macOS 在屏幕刷新时提交画面，保留已有的其他特性', () => {
  const commandLine = setup()
  configureMacPresentation(commandLine, 'darwin')
  expect(commandLine.appendSwitch).toHaveBeenCalledExactlyOnceWith(
    'enable-features',
    'VSyncAlignedPresentation',
  )
  const other = setup('VSyncAlignedPresentationForScrolling')
  configureMacPresentation(other, 'darwin')
  expect(other.appendSwitch).toHaveBeenCalledExactlyOnceWith(
    'enable-features',
    'VSyncAlignedPresentationForScrolling,VSyncAlignedPresentation',
  )
})

it('不改变 Windows 和 Linux 的画面提交策略', () => {
  const commandLine = setup()
  configureMacPresentation(commandLine, 'linux')
  configureMacPresentation(commandLine, 'win32')
  expect(commandLine.appendSwitch).not.toHaveBeenCalled()
})

it.each([
  ['Other', 'VSyncAlignedPresentation'],
  ['VSyncAlignedPresentation<Trial', ''],
  ['Other,VSyncAlignedPresentation', ''],
  ['Other,*VSyncAlignedPresentation:mode/1', ''],
])('尊重显式开关 %s / %s', (enabled, disabled) => {
  const commandLine = setup(enabled, disabled)
  configureMacPresentation(commandLine, 'darwin')
  expect(commandLine.appendSwitch).not.toHaveBeenCalled()
})
