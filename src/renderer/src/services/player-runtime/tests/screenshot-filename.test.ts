import { describe, expect, it } from 'vitest'
import { formatScreenshotTime, screenshotFileName } from '../screenshot/filename'

describe('截图文件名', () => {
  it('番剧名、剧集与毫秒时间戳', () => {
    expect(
      screenshotFileName({
        animeTitle: 'Re:ゼロから始める異世界生活',
        episodeTitle: '第3话 再会的魔女',
        fileName: 'ignored.mkv',
        time: 754.567,
      }),
    ).toBe('Re：ゼロから始める異世界生活 - 第3话 再会的魔女 - 00.12.34.567.png')
  })

  it('替换 Windows 与 macOS 不允许的字符', () => {
    const name = screenshotFileName({
      animeTitle: 'かぐや様は告らせたい？ <天才たち|の> "恋愛" 頭脳戦*/\\',
      fileName: 'x',
      time: 0,
    })
    expect(name).not.toMatch(/[\\/:*?"<>|]/)
    expect(name).toContain('告らせたい？')
  })

  it('未匹配到番剧时用去掉扩展名的文件名', () => {
    expect(screenshotFileName({ fileName: '[Group] Show - 01 [1080p].mkv', time: 3661.5 })).toBe(
      '[Group] Show - 01 [1080p] - 01.01.01.500.png',
    )
  })

  it('去掉控制字符和结尾的句点与空格，避开保留名', () => {
    expect(screenshotFileName({ fileName: 'a\u0007b... .mp4', time: 0 })).toBe('ab - 00.00.00.000.png')
    expect(screenshotFileName({ fileName: 'CON.mp4', time: 0 })).toBe('CON_ - 00.00.00.000.png')
    expect(screenshotFileName({ fileName: '', time: 0 })).toBe('Marchen - 00.00.00.000.png')
  })

  it('标题部分限制长度且不截断代理对', () => {
    const name = screenshotFileName({ animeTitle: '😂'.repeat(200), fileName: 'x', time: 0 })
    const title = name.replace(/ - 00\.00\.00\.000\.png$/, '')
    expect([...title]).toHaveLength(80)
    expect(title).not.toMatch(/[\uD800-\uDBFF]$/)
  })

  it('时间戳补零', () => {
    expect(formatScreenshotTime(0.004)).toBe('00.00.00.004')
    expect(formatScreenshotTime(36_000)).toBe('10.00.00.000')
    expect(formatScreenshotTime(Number.NaN)).toBe('00.00.00.000')
  })
})
