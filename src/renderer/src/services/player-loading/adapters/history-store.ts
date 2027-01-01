/**
 * HistoryStore adapter：使用 IndexedDB (Dexie) 管理播放历史
 *
 * 负责历史记录的读写，包括首次创建和后续更新。
 * 首次匹配时异步获取动漫封面和新番状态（不阻塞播放）。
 * 同时将作品信息写入 library 表。
 */

import type { HistoryEntry, HistoryStore } from '@marchen-dev/player-loading'
import { isSampleHash } from '@marchen-dev/shared/media'
import { db } from '@renderer/database/db'
import { syncLibraryMatch, upsertLibraryEntry } from '@renderer/database/lib/library-writer'
import { assertPersistentMediaPath } from '@renderer/database/persistence/media-path'
import { apiClient } from '@renderer/request'

export class IndexedDBHistoryStore implements HistoryStore {
  async save(entry: HistoryEntry, isCurrent: () => boolean = () => true): Promise<void> {
    // 示例视频不进入 HISTORY；加载服务的操作边界已跳过，这里再兜底一次
    if (isSampleHash(entry.hash)) return
    assertPersistentMediaPath(entry)
    const { hash } = entry
    // 首次历史和用户来源一起落盘；切换/取消在事务内失败会回滚，不留下半条记录。
    const refresh = await db.transaction('rw', db.history, db.library, async () => {
      const check = () => {
        if (!isCurrent()) throw new DOMException('视频已切换或操作已取消', 'AbortError')
      }
      check()
      const existing = await db.history.get(hash)
      check()
      // 无 source 的重新匹配只能更新已有文件，不能复活已删除的记录。
      if (!existing && !entry.source) return false
      const historyData = { ...entry, updatedAt: new Date().toISOString() }
      if (existing) {
        await db.history.update(hash, historyData)
      } else {
        await db.history.add({ ...historyData, progress: 0, duration: 0 })
      }
      check()
      const missing = await syncLibraryMatch(hash, existing, entry.animeId, entry.episodeId)
      check()
      return missing || existing?.animeId !== entry.animeId
    })
    if (refresh && entry.animeId && entry.episodeId)
      void this.updateBangumiData(hash, entry.animeId, entry.episodeId)
  }

  async get(hash: string): Promise<HistoryEntry | null> {
    const record = await db.history.get(hash)
    if (!record) return null
    return record as unknown as HistoryEntry
  }

  /**
   * 异步获取动漫封面和新番状态，并写入 library 表
   */
  private async updateBangumiData(hash: string, animeId: number, episodeId: number): Promise<void> {
    try {
      const detail = await apiClient.bangumi.getBangumiDetailById(animeId)
      if (detail.bangumi.animeId !== animeId) return
      await upsertLibraryEntry(detail, episodeId, hash)
      const shin = await apiClient.bangumi.getBangumiShin()
      await db.transaction('rw', db.history, async () => {
        const current = await db.history.get(hash)
        if (current?.animeId !== animeId || current.episodeId !== episodeId) return
        await db.history.update(hash, {
          cover: detail.bangumi.imageUrl,
          newBangumi: shin.bangumiList.some((item) => item.animeId === animeId),
        })
      })
    } catch (error) {
      console.error('获取动漫详情失败:', error)
    }
  }
}

export const historyStore = new IndexedDBHistoryStore()
