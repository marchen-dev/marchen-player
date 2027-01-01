import type { DB_Library } from '../schemas/library'
import { db } from '../db'
import { playbackIndex, providerIndex, thumbnailIndex } from '../db.schema'

export interface LibraryPlayback {
  hash: string
  kind: string
  sourceId?: string
  progress: number
  duration: number
}

// 两个游标读同一快照。keys() 只取索引字段，不反序列化历史中的弹幕、字幕和截图。
export function readPlayback() {
  return db.transaction('r', db.history, async () => {
    const [rows, providers] = await Promise.all([
      db.history.orderBy(playbackIndex).keys(),
      db.history.orderBy(providerIndex).keys(),
    ])
    const sourceIds = new Map(providers as unknown as [string, string][])
    return (rows as unknown as [string, string, number, number][]).map(
      ([hash, kind, progress, duration]): LibraryPlayback => ({
        hash,
        kind,
        progress,
        duration,
        sourceId: sourceIds.get(hash),
      }),
    )
  })
}

export async function readThumbnails(hashes: string[]) {
  if (!hashes.length) return new Map<string, string>()
  const index = db.history.where(thumbnailIndex)
  // IndexedDB 的数组键排在字符串后面，用 [] 作为该 hash 下全部截图的上界。
  const query =
    hashes.length === 1
      ? index.between([hashes[0]], [hashes[0], []])
      : index.inAnyRange([...new Set(hashes)].map((hash) => [[hash], [hash, []]] as const))
  const keys = await query.keys()
  return new Map(keys as unknown as [string, string][])
}

function missingWatchMarker(item: DB_Library) {
  // 手动重置只清剧集 ID，保留观看时间，不能把它重新加回继续观看。
  return item.lastWatchedEpisodeId == null && !item.lastWatchedAt
}

/** 旧版优先播放可能只保存了进度。用已有索引筛选，只按主键读取待修复的剧集。 */
export async function recoverWatchMarkers(shows: DB_Library[], playback: LibraryPlayback[]) {
  const missing = shows.filter(missingWatchMarker)
  if (!missing.length) return
  const played = new Set(
    playback.filter((row) => row.progress > 0 && row.duration > 0).map((row) => row.hash),
  )
  for (const show of missing) {
    if (!show.episodes.some((ep) => ep.fileHash && played.has(ep.fileHash))) continue
    await db.transaction('rw', db.library, db.history, async () => {
      const current = await db.library.get(show.animeId)
      if (!current || !missingWatchMarker(current)) return
      let latest: { lastWatchedEpisodeId: number; lastWatchedAt: string } | undefined
      for (const { episodeId, fileHash } of current.episodes) {
        if (!fileHash || !played.has(fileHash)) continue
        const record = await db.history.get(fileHash)
        if (
          record?.animeId !== current.animeId ||
          record.episodeId !== episodeId ||
          !(record.progress > 0 && record.duration > 0) ||
          !record.updatedAt ||
          (latest && latest.lastWatchedAt >= record.updatedAt)
        )
          continue
        latest = { lastWatchedEpisodeId: episodeId, lastWatchedAt: record.updatedAt }
      }
      if (latest) await db.library.update(current.animeId, latest)
    })
  }
}
