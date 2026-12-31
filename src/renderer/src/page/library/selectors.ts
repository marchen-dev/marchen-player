import type { LibraryPlayback } from '@renderer/database/lib/library-playback'
import type { DB_Library } from '@renderer/database/schemas/library'
import { isRemoteKind } from '@marchen-dev/shared/media'
import { resumeTime } from '@renderer/services/history/progress'
import { imageUrl, posterSources } from '@renderer/services/library/artwork'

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

// 90% 只用于推荐连续下一集，手动打开剧集始终按实际时间续播。
function nearEnd(pos?: EpisodeProgress) {
  return pos && pos.duration > 0 && pos.progress / pos.duration >= 0.9
}

export function continueEpisode(item: DB_Library, progress: Map<string, EpisodeProgress>) {
  const last = lastEpisode(item)
  if (!last?.fileHash) return
  const pos = progress.get(last.fileHash)
  if (nearEnd(pos)) {
    const next = item.episodes.find((ep) => ep.episodeNumber === last.episodeNumber + 1)
    if (next?.fileHash && !nearEnd(progress.get(next.fileHash))) return next
  }
  return resumeTime(pos) > 0 ? last : undefined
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
  continuing?: boolean
}
export function watchingSources({ item, next }: LibraryEntry) {
  return [
    imageUrl(next?.stillPath, 'w300'),
    imageUrl(item.artwork?.backdropPath, 'w1280'),
    ...posterSources(item),
  ]
}

export function playbackPosition(position?: EpisodeProgress) {
  if (!position || !(position.duration > 0 && position.progress > 0)) return
  return position.progress > position.duration
    ? { ...position, progress: position.duration }
    : position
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

export function libraryRows(
  shows: DB_Library[],
  records: LibraryPlayback[],
  language: string,
  providers?: Set<string>,
) {
  const available = new Map<string, string>()
  const progress = new Map<string, EpisodeProgress>()
  for (const { hash, kind, sourceId, duration, progress: time } of records) {
    if (kind === 'provider-item' && providers && (!sourceId || !providers.has(sourceId))) continue
    available.set(hash, kind)
    if (duration > 0) progress.set(hash, { duration, progress: time })
  }
  const byId = new Map<number, LibraryEntry>()
  for (const original of shows) {
    let source: LibrarySource | undefined
    const item = {
      ...original,
      episodes: original.episodes.map((ep) => {
        if (!ep.fileHash) return ep
        const kind = available.get(ep.fileHash)
        if (!kind) return { ...ep, fileHash: undefined }
        if (kind === 'electron-file') source = mergeLibrarySource(source, 'local')
        else if (isRemoteKind({ kind })) source = mergeLibrarySource(source, 'remote')
        return ep
      }),
    }
    const resume = continueEpisode(item, progress)
    const next = resume ?? firstPlayable(item)
    byId.set(item.animeId, {
      item,
      next,
      source,
      continuing: !!resume,
      position: next?.fileHash ? playbackPosition(progress.get(next.fileHash)) : undefined,
    })
  }
  const rows = (list: DB_Library[]) => list.map((item) => byId.get(item.animeId)!)
  const all = rows(filterLibrary(shows, '', 'added', language))
  const watching = rows(filterLibrary(shows, '', 'recent', language)).filter((e) => e.continuing)
  return { byId, watching, all }
}
