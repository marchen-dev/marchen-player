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
