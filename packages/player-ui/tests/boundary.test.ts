import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  resolveControllerPosition,
  withControllerPosition,
} from '../src/controls/controller-position'
import { formatTime } from '../src/lib/format-time'

describe('共用播放控件', () => {
  it('不依赖宿主业务模块', () => {
    const root = join(import.meta.dirname, '../src')
    for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!/\.tsx?$/.test(file)) continue
      expect(readFileSync(join(root, file), 'utf8'), file).not.toMatch(
        /@renderer|@main|@marchen(?:-dev)?\/|apps\/site|src\/renderer|window\.electron/,
      )
    }
  })
  it('归一化位置可独立于宿主设置保存', () => {
    const initial = { enabled: true }
    const position = { xRatio: 0, yRatio: 1 }
    const next = withControllerPosition(initial, position)
    expect(resolveControllerPosition(next.controllerPosition)).toEqual(position)
    expect(initial).toEqual({ enabled: true })
  })
  it('兼容媒体元信息尚未返回和跨小时播放', () => {
    expect(formatTime(NaN)).toBe('0:00')
    expect(formatTime(3661.5)).toBe('1:01:01')
  })
})
