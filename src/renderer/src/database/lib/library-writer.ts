import type { BangumiDetailResponseModel } from '@renderer/request/models/bangumi'
import { apiClient } from '@renderer/request'
import { requestArtwork } from '@renderer/services/library/artwork-sync'
import { db } from '../db'
import { mergeLibraryMetadata } from './library-metadata'

function prefetch(animeId: number) {
  if (typeof window !== 'undefined' && window.electron) requestArtwork(animeId, 'match')
}

/**
 * 将作品信息写入 library 表（幂等：已存在则更新，不存在则创建）
 */
export async function upsertLibraryEntry(
  bangumiDetail: BangumiDetailResponseModel,
  episodeId: number,
  fileHash: string,
): Promise<void> {
  await db.transaction('rw', db.library, async () => {
    const existing = await db.library.get(bangumiDetail.bangumi.animeId)
    const entry = mergeLibraryMetadata(existing, bangumiDetail)
    entry.episodes = entry.episodes.map((ep) =>
      ep.episodeId === episodeId ? { ...ep, fileHash } : ep,
    )
    await db.library.put(entry)
  })
  prefetch(bangumiDetail.bangumi.animeId)
}

/** 只有媒体实际 ready/playing 后才把作品推进“最近观看”。 */
export async function markEpisodeStarted(
  animeId: number,
  episodeId: number,
  fileHash: string,
): Promise<void> {
  let existing = await db.library.get(animeId)
  if (!existing) {
    const bangumiDetail = await apiClient.bangumi.getBangumiDetailById(animeId)
    await upsertLibraryEntry(bangumiDetail, episodeId, fileHash)
    existing = await db.library.get(animeId)
  }
  if (!existing) return
  await db.library.update(animeId, {
    lastWatchedEpisodeId: episodeId,
    lastWatchedAt: new Date().toISOString(),
  })
}

/**
 * 标记某集为已观看
 */
export async function markEpisodeWatched(animeId: number, episodeId: number): Promise<void> {
  const existing = await db.library.get(animeId)
  if (!existing) return

  if (existing.watchedEpisodeIds.includes(episodeId)) {
    // 已标记，只更新时间
    await db.library.update(animeId, {
      lastWatchedAt: new Date().toISOString(),
    })
  } else {
    await db.library.update(animeId, {
      watchedEpisodeIds: [...existing.watchedEpisodeIds, episodeId],
      lastWatchedEpisodeId: episodeId,
      lastWatchedAt: new Date().toISOString(),
    })
  }
}

/**
 * 重新匹配后更新 library 表的关联关系
 * 从旧作品中移除 fileHash，在新作品中添加
 */
export async function handleRematchLibraryUpdate(
  oldAnimeId: number | undefined,
  newAnimeId: number,
  newEpisodeId: number,
  fileHash: string,
): Promise<void> {
  try {
    // 从旧作品中移除 fileHash 关联
    if (oldAnimeId && oldAnimeId !== newAnimeId) {
      const oldEntry = await db.library.get(oldAnimeId)
      if (oldEntry) {
        const episodes = oldEntry.episodes.map((ep) =>
          ep.fileHash === fileHash ? { ...ep, fileHash: undefined } : ep,
        )
        await db.library.update(oldAnimeId, { episodes })
      }
    }

    // 在新作品中添加 fileHash 关联
    const newEntry = await db.library.get(newAnimeId)
    if (newEntry) {
      const episodes = newEntry.episodes.map((ep) =>
        ep.episodeId === newEpisodeId ? { ...ep, fileHash } : ep,
      )

      await db.library.update(newAnimeId, {
        episodes,
      })
      prefetch(newAnimeId)
    } else {
      // 新作品不存在于 library 中，获取详情并创建
      const bangumiDetail = await apiClient.bangumi.getBangumiDetailById(newAnimeId)
      await upsertLibraryEntry(bangumiDetail, newEpisodeId, fileHash)
    }
  } catch (error) {
    console.error('重新匹配后更新 library 失败:', error)
  }
}

/**
 * 重置作品观看进度：清空已看集与 lastWatched 指针。
 * 单集播放进度保存在 history 中，这里不动，重新打开某集仍可续播。
 */
export async function resetLibraryProgress(animeId: number): Promise<void> {
  await db.library.update(animeId, {
    watchedEpisodeIds: [],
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
