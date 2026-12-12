import { describe, expect, it } from 'vitest'
import { effectiveComposeOptions } from '../screenshot/session'

describe('截图合成选项', () => {
  it('偏好只能去掉截图时屏幕上已有的内容', () => {
    expect(
      effectiveComposeOptions(
        { danmaku: true, subtitle: true, cropLetterbox: true },
        { danmaku: false, subtitle: true, letterbox: false },
      ),
    ).toEqual({ danmaku: false, subtitle: true, cropLetterbox: false })
  })

  it('偏好关闭时即使屏幕上有内容也不包含', () => {
    expect(
      effectiveComposeOptions(
        { danmaku: false, subtitle: false, cropLetterbox: false },
        { danmaku: true, subtitle: true, letterbox: true },
      ),
    ).toEqual({ danmaku: false, subtitle: false, cropLetterbox: false })
  })
})
