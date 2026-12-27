import { describe, expect, it } from 'vitest'
import { detectCompatSupport } from '../compat-support'
describe('compat 产品支持范围', () => {
  it('safari/Firefox 即使有解码 API 也不开放，桌面 Chromium/Electron 允许', () => {
    for (const ua of [
      'Version/18.0 Safari/605.1',
      'Firefox/140.0',
      'CriOS/140.0 Safari/605.1',
      'FxiOS/140.0',
    ])
      expect(detectCompatSupport(ua, false, true).supported).toBe(false)
    expect(detectCompatSupport('Chrome/140.0 Safari/537.36', false, true).supported).toBe(true)
    expect(detectCompatSupport('MarchenPlayer/1.0', true, true).supported).toBe(true)
    expect(detectCompatSupport('Chrome/140.0', false, false).supported).toBe(false)
  })
})
