import { describe, expect, it } from 'vitest'
import { importNotice } from '../toast/import-notice'

const subtitle = { imported: true, name: '简体.srt' } as const
const file = { imported: true, total: 1234, skipped: 0 } as const
const failed = { imported: false, message: '无法解析' } as const
describe('播放中导入结果', () => {
  it('取消不弹，单个字幕保留文件名和两秒展示时间', () => {
    expect(importNotice([])).toBeUndefined()
    expect(importNotice([subtitle])).toMatchObject({
      kind: 'success',
      duration: 2000,
      message: '已加载字幕「简体.srt」',
    })
  })
  it('单个弹幕文件显示条数，多个文件合并统计', () => {
    expect(importNotice([file])).toMatchObject({
      kind: 'success',
      duration: 2000,
      message: '已导入 1,234 条弹幕',
    })
    expect(importNotice([file, file])?.message).toBe('已导入 2 个文件，共 2,468 条弹幕')
    expect(importNotice([subtitle, file])?.message).toBe('已导入 1 个字幕文件和 1 个弹幕文件')
  })
  it('部分失败或跳过的条目只显示一条四秒摘要，单个失败保留具体原因', () => {
    const partial = { ...file, skipped: 2 }
    expect(importNotice([failed])).toMatchObject({ message: failed.message, duration: 5000 })
    expect(importNotice([partial, file])).toMatchObject({
      duration: 4000,
      message: '已导入 2,468 条弹幕，跳过 2 条',
    })
    expect(importNotice([subtitle, failed])).toMatchObject({
      duration: 4000,
      message: '已导入 1 个文件，1 个失败',
    })
    expect(importNotice([failed, partial, subtitle])?.message).toBe(
      '已导入 2 个文件，1 个失败，跳过 2 条弹幕',
    )
  })
})
