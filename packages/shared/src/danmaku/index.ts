import type { FailureResult } from '../errors'
/** 所有来源共用的播放器弹幕格式，平台原始响应不跨 IPC。 */
export interface CommentModel {
  cid: number
  m: string
  p: string
}
export interface CommentsData {
  count: number
  comments: CommentModel[]
}
export interface LinkIdentity {
  provider: string
  videoId: string
  canonicalUrl: string
}
interface EntryBase {
  source: string
  selected?: boolean
  content: CommentsData
}
export type DanmakuEntry =
  | (EntryBase & { type: 'auto' | 'local' })
  | (EntryBase & LinkIdentity & { type: 'link'; title: string; offsetSeconds: number })
export type LinkDanmakuEntry = Extract<DanmakuEntry, { type: 'link' }>
export interface LinkProgress {
  requestId: string
  stage: 'metadata' | 'comments'
  title?: string
  completed: number
  total?: number
  count: number
}
export interface LinkResult {
  identity: LinkIdentity
  title: string
  content: CommentsData
  skipped: number
  segments: number
}
export interface LinkSelection {
  title: string
  /** 整季没有默认选择，单视频直接确认，多 P 允许改选。 */
  kind?: 'single' | 'parts'
  requestedPage?: number
  episodes: Array<{ title: string; url: string; page?: number }>
}
export type LinkResponse =
  | { ok: true; result: LinkResult; selection?: never }
  | { ok: true; selection: LinkSelection; result?: never }
  | FailureResult
export const linkSourceId = (identity: LinkIdentity) =>
  `link:${identity.provider}:${identity.videoId}`
export function validateOffset(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > 3600)
    throw new Error('时间偏移须在 -3600 到 3600 秒之间')
  return Math.round(value * 10) / 10
}
/** 原始数据永不改写，避免反复调整累加偏移；零秒之前的弹幕只在派生列表隐藏。 */
export function mergeSources(entries: DanmakuEntry[]): CommentModel[] {
  // 只提取一次排序键。保留原始对象，链接弹幕仅在派生副本上改写时间前缀。
  const rows: Array<{ time: number; comment: CommentModel }> = []
  for (const entry of entries) {
    if (!entry.selected) continue
    const offset = entry.type === 'link' ? validateOffset(entry.offsetSeconds ?? 0) : null
    for (const comment of entry.content.comments) {
      if (typeof comment?.p !== 'string') continue
      const separator = comment.p.indexOf(',')
      const prefix = separator < 0 ? comment.p : comment.p.slice(0, separator)
      if (!prefix.trim()) continue
      const time = Number(prefix) + (offset ?? 0)
      if (!Number.isFinite(time)) continue
      if (offset === null) {
        rows.push({ time, comment })
      } else if (time >= 0) {
        const rounded = Math.round(time * 1000) / 1000
        const suffix = separator < 0 ? '' : comment.p.slice(separator)
        rows.push({ time: rounded, comment: { ...comment, p: String(rounded) + suffix } })
      }
    }
  }
  return rows.sort((a, b) => a.time - b.time).map((row) => row.comment)
}
