import type { AnnouncementContext } from '../policy'
import { describe, expect, it } from 'vitest'
import {
  compareVersions,
  markAnnouncementHandled,
  markAnnouncementShown,
  pruneAnnouncementRecords,
  selectAnnouncement,
} from '../policy'
import { parseAnnouncements } from '../schema'

const QQ_GROUP = {
  id: 'qq-group-2026-12',
  icon: 'group',
  title: { 'zh-CN': '加入 Marchen 交流群' },
  body: { 'zh-CN': '和开发者直接交流，抢先了解新版本' },
  hint: { 'zh-CN': '之后也可以在 设置 → 关于 里加入' },
  hintAction: { type: 'settings', tab: 'about' },
  action: {
    label: { 'zh-CN': '加入' },
    target: { type: 'url', url: 'https://qm.qq.com/q/hrUlHbka2c' },
  },
}

const HOUR = 60 * 60 * 1000

const context = (overrides: Partial<AnnouncementContext> = {}): AnnouncementContext => ({
  platform: 'web',
  version: '1.1.13',
  language: 'zh-CN',
  now: 1_000_000_000_000,
  records: {},
  ...overrides,
})

const parse = (...notices: unknown[]) => parseAnnouncements({ v: 1, notices }).notices

describe('parseAnnouncements', () => {
  it('解析完整的通知并补上默认频率', () => {
    const [notice] = parse(QQ_GROUP)
    expect(notice).toMatchObject({
      id: 'qq-group-2026-12',
      icon: 'group',
      maxShows: 1,
      hintAction: { type: 'settings', tab: 'about' },
      action: { target: { type: 'url', url: 'https://qm.qq.com/q/hrUlHbka2c' } },
    })
  })

  it('接受字符串形式的 JSON', () => {
    expect(parseAnnouncements(JSON.stringify({ v: 1, notices: [QQ_GROUP] })).notices).toHaveLength(
      1,
    )
  })

  it('格式版本不认识或整体不合法时不显示任何通知', () => {
    expect(parseAnnouncements({ v: 2, notices: [QQ_GROUP] }).notices).toEqual([])
    expect(parseAnnouncements('not json').notices).toEqual([])
    expect(parseAnnouncements(undefined).notices).toEqual([])
    expect(parseAnnouncements({ v: 1 }).notices).toEqual([])
  })

  it('只跳过不合法的条目，其他照常', () => {
    const result = parseAnnouncements({
      v: 1,
      notices: [
        {
          ...QQ_GROUP,
          id: 'http-link',
          action: { label: { 'zh-CN': '去' }, target: { type: 'url', url: 'http://a.com' } },
        },
        { ...QQ_GROUP, id: 'bad-tab', hintAction: { type: 'settings', tab: 'secret' } },
        { ...QQ_GROUP, id: 'bad-icon', icon: 'rocket' },
        { ...QQ_GROUP, id: 'no-title', title: {} },
        { ...QQ_GROUP, id: 'bad id!' },
        QQ_GROUP,
        QQ_GROUP,
      ],
    })
    expect(result.notices.map((notice) => notice.id)).toEqual(['qq-group-2026-12'])
    expect(result.skipped.map((item) => item.id)).toEqual([
      'http-link',
      'bad-tab',
      'bad-icon',
      'no-title',
      'bad id!',
      'qq-group-2026-12',
    ])
  })
})

describe('selectAnnouncement', () => {
  it('按当前语言取文字；标题缺当前语言时不显示', () => {
    const notices = parse(QQ_GROUP)
    expect(selectAnnouncement(notices, context())?.title).toBe('加入 Marchen 交流群')
    expect(selectAnnouncement(notices, context({ language: 'en' }))).toBeNull()
  })

  it('引导文字或按钮缺当前语言时只去掉这一项', () => {
    const [notice] = parse({ ...QQ_GROUP, title: { 'zh-CN': '标题', en: 'Title' } })
    const localized = selectAnnouncement([notice!], context({ language: 'en' }))
    expect(localized).toMatchObject({ title: 'Title' })
    expect(localized?.hint).toBeUndefined()
    expect(localized?.hintAction).toBeUndefined()
    expect(localized?.action).toBeUndefined()
  })

  it('按平台、版本与时间段筛选', () => {
    const web = parse({ ...QQ_GROUP, platforms: ['electron'] })
    expect(selectAnnouncement(web, context())).toBeNull()
    expect(selectAnnouncement(web, context({ platform: 'electron' }))).not.toBeNull()

    const versioned = parse({ ...QQ_GROUP, minVersion: '1.2.0', maxVersion: '1.3.0' })
    expect(selectAnnouncement(versioned, context({ version: '1.1.13' }))).toBeNull()
    expect(selectAnnouncement(versioned, context({ version: '1.2.5-beta.1' }))).not.toBeNull()
    expect(selectAnnouncement(versioned, context({ version: '1.3.1' }))).toBeNull()
    expect(selectAnnouncement(versioned, context({ version: 'dev' }))).toBeNull()

    const scheduled = parse({
      ...QQ_GROUP,
      startAt: '2026-12-20T00:00:00+08:00',
      endAt: '2026-12-31T00:00:00+08:00',
    })
    expect(
      selectAnnouncement(scheduled, context({ now: Date.parse('2026-12-19T12:00:00+08:00') })),
    ).toBeNull()
    expect(
      selectAnnouncement(scheduled, context({ now: Date.parse('2026-12-25T12:00:00+08:00') })),
    ).not.toBeNull()
    expect(
      selectAnnouncement(scheduled, context({ now: Date.parse('2026-12-31T00:00:00+08:00') })),
    ).toBeNull()
  })

  it('按数组顺序取第一条可以显示的', () => {
    const notices = parse(
      { ...QQ_GROUP, id: 'first', platforms: ['electron'] },
      { ...QQ_GROUP, id: 'second' },
      { ...QQ_GROUP, id: 'third' },
    )
    expect(selectAnnouncement(notices, context())?.id).toBe('second')
  })
})

describe('显示次数', () => {
  it('默认只显示一次，显示后不再出现', () => {
    const notices = parse(QQ_GROUP)
    const records = markAnnouncementShown({}, 'qq-group-2026-12', context().now)
    expect(selectAnnouncement(notices, context({ records }))).toBeNull()
  })

  it('多次显示按间隔出现，点过后记满不再出现', () => {
    const notices = parse({ ...QQ_GROUP, maxShows: 3, intervalHours: 24 })
    const now = context().now
    let records = markAnnouncementShown({}, 'qq-group-2026-12', now)
    expect(selectAnnouncement(notices, context({ records, now: now + 23 * HOUR }))).toBeNull()
    expect(selectAnnouncement(notices, context({ records, now: now + 24 * HOUR }))).not.toBeNull()

    records = markAnnouncementHandled(records, 'qq-group-2026-12', 3)
    expect(records['qq-group-2026-12']?.shows).toBe(3)
    expect(selectAnnouncement(notices, context({ records, now: now + 100 * HOUR }))).toBeNull()
  })

  it('清掉已经不在下发内容里的记录；下发为空时不清理', () => {
    const records = {
      keep: { shows: 1, lastShownAt: 1 },
      gone: { shows: 1, lastShownAt: 1 },
    }
    expect(pruneAnnouncementRecords(records, parse({ ...QQ_GROUP, id: 'keep' }))).toEqual({
      keep: records.keep,
    })
    expect(pruneAnnouncementRecords(records, [])).toBe(records)
  })
})

describe('compareVersions', () => {
  it('比较三段版本号，忽略预发布后缀', () => {
    expect(compareVersions('1.1.13', '1.2.0')).toBeLessThan(0)
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0)
    expect(compareVersions('1.2.0-beta.1', '1.2.0')).toBe(0)
    expect(compareVersions('dev', '1.0.0')).toBeNull()
  })
})
