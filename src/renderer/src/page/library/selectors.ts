import type { DB_Library } from '@renderer/database/schemas/library'
import { isCompleted as episodeFinished } from '@renderer/services/player-runtime/history/playback-history-adapter'

export type LibrarySort = 'added' | 'recent' | 'name'
export interface EpisodeProgress {
  progress: number
  duration: number
}

export function filterLibrary(
  shows: DB_Library[],
  query: string,
  order: LibrarySort,
  language: string,
) {
  const term = query.trim().toLowerCase()
  const visible = !term
    ? shows.slice()
    : shows.filter((item) => item.title.toLowerCase().includes(term))
  if (order === 'name') {
    const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' })
    return visible.sort((a, b) => collator.compare(a.title, b.title))
  }
  const date = (item: DB_Library) =>
    Date.parse(order === 'recent' ? item.lastWatchedAt || item.addedAt : item.addedAt) || 0
  return visible.sort((a, b) => date(b) - date(a))
}

export function lastEpisode(item: DB_Library) {
  return item.episodes.find((ep) => ep.episodeId === item.lastWatchedEpisodeId)
}

// 重看进度优先于旧的已看标记。播完只能接着连续的下一话，不跳过缺失的文件。
export function continueEpisode(item: DB_Library, progress: Map<string, EpisodeProgress>) {
  const last = lastEpisode(item)
  if (!last?.fileHash) return
  const pos = progress.get(last.fileHash)
  if (resumePosition(pos)) return last
  if (
    !item.watchedEpisodeIds.includes(last.episodeId) &&
    !(pos && episodeFinished(pos.progress, pos.duration))
  )
    return
  const next = item.episodes.find((ep) => ep.episodeNumber === last.episodeNumber + 1)
  if (!next?.fileHash) return
  const nextPos = progress.get(next.fileHash)
  if (nextPos && episodeFinished(nextPos.progress, nextPos.duration)) return
  if (!item.watchedEpisodeIds.includes(next.episodeId) || resumePosition(nextPos)) return next
  return undefined
}
export function firstPlayable(item: DB_Library) {
  return item.episodes
    .filter((ep) => ep.fileHash)
    .sort((a, b) => a.episodeNumber - b.episodeNumber)[0]
}

/**
 * 作品已导入剧集的媒体来源：本地文件（含下载完成的视频）、远程 URL，或两者都有。
 * 由播放记录的 source 推导，没有可识别来源时为 undefined。
 */
export type LibrarySource = 'local' | 'remote' | 'mixed'

export function mergeLibrarySource(
  current: LibrarySource | undefined,
  next: 'local' | 'remote',
): LibrarySource {
  if (!current || current === next) return next
  return 'mixed'
}

/** 是否存在可在系统文件管理器中定位的本地文件 */
export function hasLocalSource(source: LibrarySource | undefined): boolean {
  return source === 'local' || source === 'mixed'
}

export type Section = 'watching'
export interface LibraryEntry {
  item: DB_Library
  next?: DB_Library['episodes'][number]
  source?: LibrarySource
  position?: EpisodeProgress
  thumbnail?: string
  continuing?: boolean
}
export function resumePosition(position?: EpisodeProgress) {
  return position &&
    position.duration > 0 &&
    position.progress > 0 &&
    !episodeFinished(position.progress, position.duration)
    ? position
    : undefined
}
export function episodeName(title: string) {
  return title.trim().replace(/^(?:第\s*\d+\s*[话話集]|(?:ep(?:isode)?\s*)?\d+)$/i, '')
}
export function preferGallery(total: number, stills: number, onlyPlayable = false) {
  return total > 0 && (onlyPlayable ? stills > 0 : stills / total >= 0.7)
}
export function summaryLine(value: string) {
  const line = value.trim().split(/\r?\n/)[0] ?? ''
  const first = line.match(/^.{8,56}?[。！？!?]/u)?.[0]
  return first ?? line
}
