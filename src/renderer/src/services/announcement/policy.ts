import type { AppLanguage } from '@marchen-dev/i18n'
import type {
  Announcement,
  AnnouncementIcon,
  AnnouncementPlatform,
  AnnouncementTarget,
} from './schema'

/**
 * 远程通知的显示规则（纯函数）：哪条通知可以显示、显示后怎么记次数。
 * 时机（等其他提示收起、页面可见、启动后稍等）由界面层控制，这里只管「能不能」。
 */

/** 本地记录：每条通知显示过几次、最近一次什么时候 */
export interface AnnouncementRecord {
  shows: number
  lastShownAt: number
}

export type AnnouncementRecords = Record<string, AnnouncementRecord>

export interface AnnouncementContext {
  platform: AnnouncementPlatform
  version: string
  language: AppLanguage
  now: number
  records: AnnouncementRecords
}

/** 按当前语言取好文字、可以直接渲染的通知 */
export interface LocalizedAnnouncement {
  id: string
  title: string
  body?: string
  hint?: string
  /** 引导文字没有对应语言时不显示，点击动作也随之去掉 */
  hintAction?: AnnouncementTarget
  icon?: AnnouncementIcon
  action?: { label: string; target: AnnouncementTarget }
  maxShows: number
}

const HOUR_MS = 60 * 60 * 1000

const parseVersion = (version: string): [number, number, number] | null => {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim())
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null
}

/** 比较主、次、补丁三段，忽略预发布后缀；任一方读不出来时返回 null */
export const compareVersions = (a: string, b: string): number | null => {
  const left = parseVersion(a)
  const right = parseVersion(b)
  if (!left || !right) return null
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return 0
}

const inVersionRange = (notice: Announcement, version: string): boolean => {
  if (notice.minVersion) {
    const diff = compareVersions(version, notice.minVersion)
    // 本地版本号读不出来（开发构建等）时宁可不显示带版本条件的通知
    if (diff === null || diff < 0) return false
  }
  if (notice.maxVersion) {
    const diff = compareVersions(version, notice.maxVersion)
    if (diff === null || diff > 0) return false
  }
  return true
}

/** 显示次数与间隔是否允许再显示一次 */
export const isShowAllowed = (
  notice: Pick<Announcement, 'maxShows' | 'intervalHours'>,
  record: AnnouncementRecord | undefined,
  now: number,
): boolean => {
  if (!record) return true
  if (record.shows >= notice.maxShows) return false
  return now - record.lastShownAt >= notice.intervalHours * HOUR_MS
}

export const localizeAnnouncement = (
  notice: Announcement,
  language: AppLanguage,
): LocalizedAnnouncement | null => {
  const title = notice.title[language]
  // 标题没有当前语言的版本就整条不显示，例如只写了中文的通知不推给英文界面
  if (!title) return null
  const hint = notice.hint?.[language]
  const actionLabel = notice.action?.label[language]
  return {
    id: notice.id,
    title,
    body: notice.body?.[language],
    hint,
    hintAction: hint ? notice.hintAction : undefined,
    icon: notice.icon,
    action:
      notice.action && actionLabel
        ? { label: actionLabel, target: notice.action.target }
        : undefined,
    maxShows: notice.maxShows,
  }
}

/** 按数组顺序找第一条现在可以显示的通知 */
export const selectAnnouncement = (
  notices: readonly Announcement[],
  context: AnnouncementContext,
): LocalizedAnnouncement | null => {
  for (const notice of notices) {
    if (notice.platforms && !notice.platforms.includes(context.platform)) continue
    if (!inVersionRange(notice, context.version)) continue
    if (notice.startAt !== undefined && context.now < notice.startAt) continue
    if (notice.endAt !== undefined && context.now >= notice.endAt) continue
    if (!isShowAllowed(notice, context.records[notice.id], context.now)) continue
    const localized = localizeAnnouncement(notice, context.language)
    if (localized) return localized
  }
  return null
}

/** 真正出现在屏幕上时记一次 */
export const markAnnouncementShown = (
  records: AnnouncementRecords,
  id: string,
  now: number,
): AnnouncementRecords => ({
  ...records,
  [id]: { shows: (records[id]?.shows ?? 0) + 1, lastShownAt: now },
})

/**
 * 用户点了按钮、引导文字或关闭：这条到此为止，把次数记满。
 * 默认只显示一次的通知在显示时就已记满，这里不改变结果。
 */
export const markAnnouncementHandled = (
  records: AnnouncementRecords,
  id: string,
  maxShows: number,
): AnnouncementRecords => {
  const record = records[id]
  if (!record || record.shows >= maxShows) return records
  return { ...records, [id]: { ...record, shows: maxShows } }
}

/** 去掉已经不在下发内容里的通知记录，避免越积越多；下发内容为空时不清理，以防拉取失败误删 */
export const pruneAnnouncementRecords = (
  records: AnnouncementRecords,
  notices: readonly Announcement[],
): AnnouncementRecords => {
  if (notices.length === 0) return records
  const ids = new Set(notices.map((notice) => notice.id))
  const next: AnnouncementRecords = {}
  let changed = false
  for (const [id, record] of Object.entries(records)) {
    if (ids.has(id)) next[id] = record
    else changed = true
  }
  return changed ? next : records
}
