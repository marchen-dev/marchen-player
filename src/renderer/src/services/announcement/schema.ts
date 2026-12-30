import type { AppLanguage } from '@marchen-dev/i18n'
import type { AppSettingsSection } from '@marchen-dev/shared/types/renderer-handlers'
import { APP_SETTINGS_SECTIONS } from '@marchen-dev/shared/types/renderer-handlers'

/**
 * 远程通知的下发格式（PostHog Feature Flag `announcement` 的 payload）。
 *
 * 整体是 `{ v: 1, notices: [...] }`：一个 flag 可以同时放多条通知，客户端按数组顺序
 * 取第一条符合条件且还没显示够次数的。格式有不兼容的改动时提升 v，旧客户端遇到不认识的
 * 版本直接忽略，不会显示错乱。
 *
 * 校验原则是「宁可不显示，也不显示一半」：整体解析失败时不显示任何通知；单条不合法
 * （缺 id 或标题、链接不是 https、设置页或图标不在白名单）时只跳过这一条。
 */

export const ANNOUNCEMENT_FORMAT_VERSION = 1

/** 通知可用的图标；图标类名必须写在代码里才会被打包，payload 只能填这里的名字 */
export const ANNOUNCEMENT_ICONS = {
  group: 'icon-[mingcute--group-line]',
  gift: 'icon-[mingcute--gift-line]',
  info: 'icon-[mingcute--information-line]',
  sparkles: 'icon-[mingcute--sparkles-line]',
  announcement: 'icon-[mingcute--announcement-line]',
  celebrate: 'icon-[mingcute--celebrate-line]',
  download: 'icon-[mingcute--download-2-line]',
} as const

export type AnnouncementIcon = keyof typeof ANNOUNCEMENT_ICONS

export type AnnouncementPlatform = 'web' | 'electron'

/** 按界面语言分别写的文案；当前语言缺失时这一项不显示 */
export type LocalizedText = Partial<Record<AppLanguage, string>>

/** 通知里可点的去处：外部链接（只允许 https）或设置的某一页 */
export type AnnouncementTarget =
  { type: 'url'; url: string } | { type: 'settings'; tab: AppSettingsSection }

export interface Announcement {
  /** 唯一标识，本地记录与埋点都按它算；改了 id 就是一条新通知 */
  id: string
  title: LocalizedText
  body?: LocalizedText
  /** 正文下方的小字引导，例如「之后也可以在 设置 → 关于 里加入」 */
  hint?: LocalizedText
  hintAction?: AnnouncementTarget
  icon?: AnnouncementIcon
  action?: { label: LocalizedText; target: AnnouncementTarget }
  /** 不填表示两端都显示 */
  platforms?: AnnouncementPlatform[]
  minVersion?: string
  maxVersion?: string
  /** 生效时间段（毫秒时间戳，由 ISO 时间解析而来） */
  startAt?: number
  endAt?: number
  /** 最多显示几次，默认 1 */
  maxShows: number
  /** 两次显示的最短间隔（小时），只在 maxShows > 1 时有意义 */
  intervalHours: number
}

export interface ParsedAnnouncements {
  notices: Announcement[]
  /** 被跳过的条目与原因，只用于开发排查 */
  skipped: Array<{ id?: string; reason: string }>
}

const EMPTY: ParsedAnnouncements = { notices: [], skipped: [] }
const LANGUAGES: readonly AppLanguage[] = ['zh-CN', 'en']
/** id 会出现在本地记录键与人物属性名里，限制字符集与长度 */
const ID_PATTERN = /^[\w.-]{1,64}$/
const VERSION_PATTERN = /^\d+\.\d+\.\d+/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/** 无效时抛出，由单条解析统一捕获并记为跳过原因 */
class InvalidNotice extends Error {}

const parseText = (value: unknown, field: string): LocalizedText | undefined => {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new InvalidNotice(`${field} 应为按语言分别写的对象`)
  const text: LocalizedText = {}
  for (const language of LANGUAGES) {
    const item = value[language]
    if (item === undefined) continue
    if (typeof item !== 'string') throw new InvalidNotice(`${field}.${language} 应为字符串`)
    const trimmed = item.trim()
    if (trimmed) text[language] = trimmed
  }
  return text
}

const parseTarget = (value: unknown, field: string): AnnouncementTarget | undefined => {
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new InvalidNotice(`${field} 应为对象`)
  if (value.type === 'url') {
    if (typeof value.url !== 'string') throw new InvalidNotice(`${field}.url 应为字符串`)
    let url: URL
    try {
      url = new URL(value.url)
    } catch {
      throw new InvalidNotice(`${field}.url 不是合法地址`)
    }
    if (url.protocol !== 'https:') throw new InvalidNotice(`${field}.url 只允许 https`)
    return { type: 'url', url: url.href }
  }
  if (value.type === 'settings') {
    const tab = value.tab
    if (!APP_SETTINGS_SECTIONS.includes(tab as AppSettingsSection))
      throw new InvalidNotice(`${field}.tab 不在设置页白名单中`)
    return { type: 'settings', tab: tab as AppSettingsSection }
  }
  throw new InvalidNotice(`${field}.type 只支持 url / settings`)
}

const parseVersionField = (value: unknown, field: string): string | undefined => {
  if (value === undefined) return undefined
  if (typeof value !== 'string' || !VERSION_PATTERN.test(value.trim()))
    throw new InvalidNotice(`${field} 应为 x.y.z 格式的版本号`)
  return value.trim()
}

const parseTime = (value: unknown, field: string): number | undefined => {
  if (value === undefined) return undefined
  const time = typeof value === 'string' ? Date.parse(value) : Number.NaN
  if (Number.isNaN(time)) throw new InvalidNotice(`${field} 应为 ISO 时间`)
  return time
}

const parsePositive = (value: unknown, field: string, fallback: number): number => {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    throw new InvalidNotice(`${field} 应为正数`)
  return value
}

const parseNotice = (value: unknown): Announcement => {
  if (!isRecord(value)) throw new InvalidNotice('通知应为对象')
  const { id } = value
  if (typeof id !== 'string' || !ID_PATTERN.test(id))
    throw new InvalidNotice('id 只能包含字母、数字、下划线、点与连字符，最长 64 个字符')

  const title = parseText(value.title, 'title')
  if (!title || Object.keys(title).length === 0) throw new InvalidNotice('缺少标题')

  let icon: AnnouncementIcon | undefined
  if (value.icon !== undefined) {
    if (typeof value.icon !== 'string' || !Object.hasOwn(ANNOUNCEMENT_ICONS, value.icon))
      throw new InvalidNotice('icon 不在图标白名单中')
    icon = value.icon as AnnouncementIcon
  }

  let action: Announcement['action']
  if (value.action !== undefined) {
    if (!isRecord(value.action)) throw new InvalidNotice('action 应为对象')
    const label = parseText(value.action.label, 'action.label')
    const target = parseTarget(value.action.target, 'action.target')
    if (!label || Object.keys(label).length === 0 || !target)
      throw new InvalidNotice('action 需要 label 与 target')
    action = { label, target }
  }

  let platforms: AnnouncementPlatform[] | undefined
  if (value.platforms !== undefined) {
    if (
      !Array.isArray(value.platforms) ||
      value.platforms.length === 0 ||
      !value.platforms.every((item) => item === 'web' || item === 'electron')
    )
      throw new InvalidNotice('platforms 只能包含 web / electron')
    platforms = value.platforms as AnnouncementPlatform[]
  }

  return {
    id,
    title,
    body: parseText(value.body, 'body'),
    hint: parseText(value.hint, 'hint'),
    hintAction: parseTarget(value.hintAction, 'hintAction'),
    icon,
    action,
    platforms,
    minVersion: parseVersionField(value.minVersion, 'minVersion'),
    maxVersion: parseVersionField(value.maxVersion, 'maxVersion'),
    startAt: parseTime(value.startAt, 'startAt'),
    endAt: parseTime(value.endAt, 'endAt'),
    maxShows: Math.floor(parsePositive(value.maxShows, 'maxShows', 1)),
    intervalHours: parsePositive(value.intervalHours, 'intervalHours', 24),
  }
}

/**
 * 解析下发内容。PostHog 后台填的 JSON 会以对象返回，旧版本 SDK 或手动覆盖时也可能是字符串，
 * 两种都接受。
 */
export const parseAnnouncements = (raw: unknown): ParsedAnnouncements => {
  let value = raw
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value)
    } catch {
      return EMPTY
    }
  }
  if (!isRecord(value) || value.v !== ANNOUNCEMENT_FORMAT_VERSION) return EMPTY
  if (!Array.isArray(value.notices)) return EMPTY

  const result: ParsedAnnouncements = { notices: [], skipped: [] }
  const seen = new Set<string>()
  for (const item of value.notices) {
    try {
      const notice = parseNotice(item)
      if (seen.has(notice.id)) {
        // eslint-disable-next-line marchen/no-hardcoded-ui-text -- 开发排查用的跳过原因，不显示在界面上
        result.skipped.push({ id: notice.id, reason: 'id 重复' })
        continue
      }
      seen.add(notice.id)
      result.notices.push(notice)
    } catch (error) {
      if (!(error instanceof InvalidNotice)) throw error
      const id = isRecord(item) && typeof item.id === 'string' ? item.id : undefined
      result.skipped.push({ id, reason: error.message })
    }
  }
  return result
}
