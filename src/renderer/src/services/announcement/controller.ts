import type { Announcement } from './schema'
import { toLanguageTag } from '@marchen-dev/i18n'
import { jotaiStore } from '@renderer/atoms/store'
import { isDev } from '@renderer/lib/env'
import { getLanguage } from '@renderer/lib/i18n'
import { getStorageNS } from '@renderer/lib/ns'
import { isWeb } from '@renderer/lib/utils'
import { telemetry } from '@renderer/services/telemetry'
import { getRemoteConfig, onRemoteConfigChange } from '@renderer/services/telemetry/flags'
import { atom } from 'jotai'
import {
  markAnnouncementHandled,
  markAnnouncementShown,
  pruneAnnouncementRecords,
  selectAnnouncement,
} from './policy'
import { parseAnnouncements } from './schema'
import { readAnnouncementRecords, writeAnnouncementRecords } from './store'

/**
 * 远程通知的调度：从 PostHog flag 读下发内容，挑一条能显示的放进 announcementAtom，
 * 由右下角的通知位渲染。显示、点击、关闭时更新本地记录并上报。
 */

/** PostHog 里的 flag 名 */
export const ANNOUNCEMENT_FLAG = 'announcement'
/** 应用启动后稍等再出现，不和首屏加载、网页端「下载桌面版」卡片抢注意力 */
const STARTUP_DELAY_MS = 6000
/**
 * 开发调试：开发构建里优先读这个 localStorage 键的 JSON（格式与 payload 相同），
 * 不用去 PostHog 后台改 flag 就能预览。清掉 `marchen:announcements` 可以重置显示记录。
 */
const DEBUG_PAYLOAD_KEY = getStorageNS('announcement-debug')

const APP_VERSION = typeof __MARCHEN_VERSION__ === 'undefined' ? '0.0.0' : __MARCHEN_VERSION__

/** 当前待显示的通知；为空时通知位不渲染 */
export const announcementAtom = atom<Announcement | null>(null)

/** 播放器里的通知位是否挂载：挂载时由它显示（全屏可见、用毛玻璃材质），其他页面的通知位让出 */
export const playerAnnouncementHostAtom = atom(0)

/** 本次运行显示过的通知：同一次运行同一条最多出现一次 */
const shownThisRun = new Set<string>()
let notices: Announcement[] = []
let started = false
let ready = false

const readPayload = (): unknown => {
  if (isDev) {
    try {
      const debug = localStorage.getItem(DEBUG_PAYLOAD_KEY)
      if (debug) return debug
    } catch {
      /* 读不到调试内容时按线上配置处理 */
    }
  }
  return getRemoteConfig(ANNOUNCEMENT_FLAG)
}

const refreshNotices = () => {
  const parsed = parseAnnouncements(readPayload())
  if (parsed.skipped.length > 0) console.warn('[announcement] 跳过不合法的通知', parsed.skipped)
  notices = parsed.notices
  const records = readAnnouncementRecords()
  const pruned = pruneAnnouncementRecords(records, notices)
  if (pruned !== records) writeAnnouncementRecords(pruned)
}

/** 当前没有显示中的通知时，挑下一条 */
const evaluate = () => {
  if (!ready || jotaiStore.get(announcementAtom)) return
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
  const selected = selectAnnouncement(
    notices.filter((notice) => !shownThisRun.has(notice.id)),
    {
      platform: isWeb ? 'web' : 'electron',
      version: APP_VERSION,
      language: toLanguageTag(getLanguage()),
      now: Date.now(),
      records: readAnnouncementRecords(),
    },
  )
  if (!selected) return
  const notice = notices.find((item) => item.id === selected.id)
  if (notice) jotaiStore.set(announcementAtom, notice)
}

/** 开发调试用的示例内容：QQ 群通知 */
/* eslint-disable marchen/no-hardcoded-ui-text -- 只在开发构建里用于预览的示例下发内容，模拟后台配置，不走文案包 */
const DEBUG_SAMPLE = {
  v: 1,
  notices: [
    {
      id: 'debug-qq-group',
      icon: 'group',
      title: { 'zh-CN': '加入 Marchen 交流群', en: 'Join the Marchen community' },
      body: {
        'zh-CN': '和开发者直接交流，抢先了解新版本',
        en: 'Chat with the developer and hear about new releases first',
      },
      hint: {
        'zh-CN': '之后也可以在 设置 → 关于 里加入',
        en: 'You can also join later from Settings → About',
      },
      hintAction: { type: 'settings', tab: 'about' },
      action: {
        label: { 'zh-CN': '加入', en: 'Join' },
        target: { type: 'url', url: 'https://qm.qq.com/q/hrUlHbka2c' },
      },
    },
  ],
}
/* eslint-enable marchen/no-hardcoded-ui-text */

/**
 * 开发构建里挂到 window.__announcement，在控制台预览通知，不用去 PostHog 改 flag：
 * - `__announcement.preview()`：用内置示例立即弹出；也可以传入自己的 payload
 * - `__announcement.clear()`：去掉调试内容，恢复读取 PostHog
 * 每次预览都会清掉显示记录，可以反复弹出。
 */
const installDebugHelpers = () => {
  if (!isDev || typeof window === 'undefined') return
  const show = () => {
    writeAnnouncementRecords({})
    shownThisRun.clear()
    jotaiStore.set(announcementAtom, null)
    refreshNotices()
    ready = true
    evaluate()
  }
  Object.assign(window, {
    __announcement: {
      preview(payload: unknown = DEBUG_SAMPLE) {
        localStorage.setItem(DEBUG_PAYLOAD_KEY, JSON.stringify(payload))
        show()
      },
      clear() {
        localStorage.removeItem(DEBUG_PAYLOAD_KEY)
        show()
      },
    },
  })
}

/** 应用启动时调用一次；返回清理函数 */
export const startAnnouncements = (): (() => void) => {
  if (started) return () => {}
  started = true
  installDebugHelpers()
  refreshNotices()
  const unsubscribe = onRemoteConfigChange(() => {
    refreshNotices()
    evaluate()
  })
  const onVisibility = () => evaluate()
  document.addEventListener('visibilitychange', onVisibility)
  const timer = window.setTimeout(() => {
    ready = true
    evaluate()
  }, STARTUP_DELAY_MS)
  return () => {
    started = false
    ready = false
    window.clearTimeout(timer)
    unsubscribe()
    document.removeEventListener('visibilitychange', onVisibility)
  }
}

/** 通知真正出现在屏幕上时调用；同一条在本次运行只记一次 */
export const reportAnnouncementShown = (notice: Announcement, surface: 'player' | 'app') => {
  if (shownThisRun.has(notice.id)) return
  shownThisRun.add(notice.id)
  const records = markAnnouncementShown(readAnnouncementRecords(), notice.id, Date.now())
  writeAnnouncementRecords(records)
  telemetry.capture('announcement_shown', {
    announcement_id: notice.id,
    show_count: records[notice.id]?.shows ?? 1,
    surface,
    // 人物属性：flag 的投放条件可以用「announcement_seen_<id> 未设置」排除已经看过的人
    $set: { [`announcement_seen_${notice.id}`]: true },
  })
}

/** 用户点了按钮、引导文字或关闭：收起并把这条记满，再看看有没有下一条 */
export const closeAnnouncement = (notice: Announcement) => {
  writeAnnouncementRecords(
    markAnnouncementHandled(readAnnouncementRecords(), notice.id, notice.maxShows),
  )
  if (jotaiStore.get(announcementAtom)?.id === notice.id) jotaiStore.set(announcementAtom, null)
  evaluate()
}
