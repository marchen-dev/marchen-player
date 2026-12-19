import type { AnnouncementRecord, AnnouncementRecords } from './policy'
import { getStorageNS } from '@renderer/lib/ns'

const RECORDS_KEY = getStorageNS('announcements')

const isRecord = (value: unknown): value is AnnouncementRecord =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as AnnouncementRecord).shows === 'number' &&
  typeof (value as AnnouncementRecord).lastShownAt === 'number'

/** 读取本地的通知显示记录；存储不可用或内容损坏时当作没有记录 */
export const readAnnouncementRecords = (): AnnouncementRecords => {
  try {
    const raw = localStorage.getItem(RECORDS_KEY)
    if (!raw) return {}
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return {}
    const records: AnnouncementRecords = {}
    for (const [id, record] of Object.entries(parsed)) {
      if (isRecord(record)) records[id] = record
    }
    return records
  } catch {
    return {}
  }
}

export const writeAnnouncementRecords = (records: AnnouncementRecords): void => {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records))
  } catch {
    /* 存储不可用时只影响下次是否再显示 */
  }
}
