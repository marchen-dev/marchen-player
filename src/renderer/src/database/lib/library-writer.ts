import type { BangumiDetailResponseModel } from '@renderer/request/models/bangumi'
import type { DB_History } from '../schemas/history'
import type { DB_Library } from '../schemas/library'
import { apiClient } from '@renderer/request'
import { detachFileFromEpisodes } from '@renderer/services/history/records'
import { requestArtwork } from '@renderer/services/library/artwork-sync'
import { db } from '../db'
import { mergeLibraryMetadata } from './library-metadata'

function prefetch(animeId: number) {
  if (typeof window !== 'undefined' && window.electron) requestArtwork(animeId, 'match')
}

/** 同一作品内一个文件只能属于一集。纠正集号时让观看标记跟随文件。 */
function linkEpisode(item: DB_Library, episodeId: number, hash: string) {
  const move = item.episodes.some(
    (ep) => ep.episodeId === item.lastWatchedEpisodeId && ep.fileHash === hash,
  )
  const episodes = item.episodes.map((ep) => {
    if (ep.episodeId === episodeId) return { ...ep, fileHash: hash }
    return ep.fileHash === hash ? { ...ep, fileHash: undefined } : ep
  })
  return { episodes, ...(move && { lastWatchedEpisodeId: episodeId }) }
}

/** 在调用方的 history + library 写事务里迁移文件关联。返回是否需要异步补齐作品详情。 */
export async function syncLibraryMatch(
  hash: string,
  previous: DB_History | undefined,
  animeId: number | undefined,
  episodeId: number | undefined,
): Promise<boolean> {
  const previousId = previous?.animeId
  if (previousId && (previousId !== animeId || !episodeId)) {
    const old = await db.library.get(previousId)
    const episodes = old && detachFileFromEpisodes(old.episodes, hash)
    if (episodes) await db.library.update(previousId, { episodes })
  }
  if (!animeId || !episodeId) return false
  const item = await db.library.get(animeId)
  // 已移出影视库的作品重播时，由 markEpisodeStarted 在真正开播后恢复。
  if (!item) return previousId !== animeId
  const target = item.episodes.find((ep) => ep.episodeId === episodeId)
  if (
    target?.fileHash !== hash ||
    item.episodes.some((ep) => ep !== target && ep.fileHash === hash)
  )
    await db.library.update(animeId, linkEpisode(item, episodeId, hash))
  // 空目录需要修补。已知特典等未收录在正片目录的剧集，重播时不重复请求。
  return !target && (!item.episodes.length || previous?.episodeId !== episodeId)
}

/** 异步详情回来时重新核对历史，防止换片、删除或再次匹配后恢复旧关联。 */
export async function upsertLibraryEntry(
  detail: BangumiDetailResponseModel,
  episodeId: number,
  hash: string,
  isCurrent: () => boolean = () => true,
): Promise<void> {
  const animeId = detail.bangumi.animeId
  const saved = await db.transaction('rw', db.history, db.library, async () => {
    const history = await db.history.get(hash)
    if (history?.animeId !== animeId || history.episodeId !== episodeId) return false
    const existing = await db.library.get(animeId)
    if (!isCurrent()) return false
    const entry = mergeLibraryMetadata(existing, detail)
    // 两个版本先后匹配到同一集时，迟到的详情不能覆盖后一次已提交的文件。
    const target = entry.episodes.find((ep) => ep.episodeId === episodeId)
    if (!target?.fileHash) Object.assign(entry, linkEpisode(entry, episodeId, hash))
    await db.library.put(entry)
    return true
  })
  if (saved) prefetch(animeId)
}

/** 只有媒体实际 ready/playing 后才把作品推进“最近观看”。 */
export async function markEpisodeStarted(
  animeId: number,
  episodeId: number,
  fileHash: string,
  isCurrent: () => boolean,
): Promise<void> {
  if (!isCurrent()) return
  if (!(await db.library.get(animeId))) {
    const detail = await apiClient.bangumi.getBangumiDetailById(animeId)
    if (!isCurrent()) return
    await upsertLibraryEntry(detail, episodeId, fileHash, isCurrent)
  }
  if (!isCurrent()) return
  await db.transaction('rw', db.history, db.library, async () => {
    const record = await db.history.get(fileHash)
    if (!isCurrent() || record?.animeId !== animeId || record.episodeId !== episodeId) return
    await db.library.update(animeId, {
      lastWatchedEpisodeId: episodeId,
      lastWatchedAt: new Date().toISOString(),
    })
  })
}

/**
 * 重置作品观看进度：清空 lastWatched 指针。
 * 单集播放进度保存在 history 中，这里不动，重新打开某集仍可续播。
 */
export async function resetLibraryProgress(animeId: number): Promise<void> {
  await db.library.update(animeId, {
    lastWatchedEpisodeId: undefined,
  })
}

/**
 * 从影视库移除作品，只删 library 条目、保留 history。
 * 软删除语义：之后再播放该作品任意一集会经 markEpisodeStarted 自动重新入库。
 */
export async function removeLibraryEntry(animeId: number): Promise<void> {
  await db.library.delete(animeId)
}
