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
import { upsertLibraryEntry } from '@renderer/database/lib/library-writer'
import { assertPersistentMediaPath } from '@renderer/database/persistence/media-path'
import { apiClient } from '@renderer/request'
export class IndexedDBHistoryStore implements HistoryStore {
  async save(entry: HistoryEntry, isCurrent: () => boolean = () => true): Promise<void> {
    // 示例视频不进入 HISTORY；加载服务的操作边界已跳过，这里再兜底一次
    if (isSampleHash(entry.hash)) return
    assertPersistentMediaPath(entry)
    const { hash } = entry
    // 首次历史和用户来源一起落盘；切换/取消在事务内失败会回滚，不留下半条记录。
    const firstMatch = await db.transaction('rw', db.history, async () => {
      const check = () => {
        if (!isCurrent()) throw new DOMException('视频已切换或操作已取消', 'AbortError')
      }
      check()
      const existing = await db.history.get(hash)
      check()
      const historyData = { ...entry, updatedAt: new Date().toISOString() }
      if (existing) {
        await db.history.update(hash, historyData)
      } else {
        await db.history.add({ ...historyData, progress: 0, duration: 0 })
      }
      check()
      // 优先播放先保存无匹配记录，后台首次匹配后仍需补封面和新番标记。
      return !existing?.animeId
    })
    if (!isCurrent()) return
    // 作品元数据不在事务中请求，也不阻塞本地导入开播。
    if (firstMatch && entry.animeId) {
      void this.updateBangumiData(hash, entry.animeId, entry.episodeId, hash)
    } else if (entry.animeId && entry.episodeId) {
      void this.updateLibraryOnReplay(entry.animeId, entry.episodeId, hash)
    }
  }

  async get(hash: string): Promise<HistoryEntry | null> {
    const record = await db.history.get(hash)
    if (!record) return null
    return record as unknown as HistoryEntry
  }

  /**
   * 异步获取动漫封面和新番状态，并写入 library 表
   */
  private async updateBangumiData(
    primaryKey: string,
    animeId: number,
    episodeId: number | undefined,
    fileHash: string,
  ): Promise<void> {
    try {
      const [bangumiDetail, bangumiShin] = await Promise.all([
        apiClient.bangumi.getBangumiDetailById(animeId),
        apiClient.bangumi.getBangumiShin(),
      ])

      // 封面请求可能晚于重新匹配：只补充仍属于同一剧集的元数据，绝不回写旧弹幕/进度。
      const updated = await db.transaction('rw', db.history, async () => {
        const current = await db.history.get(primaryKey)
        if (current?.animeId !== animeId || current.episodeId !== episodeId) return false
        await db.history.update(primaryKey, {
          cover: bangumiDetail.bangumi.imageUrl,
          newBangumi: bangumiShin.bangumiList.some((item) => item.animeId === +animeId),
        })
        return true
      })
      if (!updated) return

      // 写入 library 表
      if (episodeId) {
        await upsertLibraryEntry(bangumiDetail, episodeId, fileHash)
      }
    } catch (error) {
      console.error('获取动漫详情失败:', error)
    }
  }

  /**
   * 重复播放时更新 library 表（只关联 fileHash，不标记已看）
   * 如果 episodes 为空（迁移产生的不完整记录），重新获取详情补全
   */
  private async updateLibraryOnReplay(
    animeId: number,
    episodeId: number,
    fileHash: string,
  ): Promise<void> {
    try {
      const existing = await db.library.get(animeId)
      if (!existing) return

      // 如果 episodes 为空（v4 迁移产生的不完整记录），重新获取详情补全
      if (existing.episodes.length === 0) {
        const bangumiDetail = await apiClient.bangumi.getBangumiDetailById(animeId)
        await upsertLibraryEntry(bangumiDetail, episodeId, fileHash)
        return
      }

      // 只关联 fileHash，不标记已看（已看由 90% 进度触发）
      const episodes = existing.episodes.map((ep) =>
        ep.episodeId === episodeId ? { ...ep, fileHash } : ep,
      )

      await db.library.update(animeId, {
        episodes,
      })
    } catch (error) {
      console.error('更新 library 失败:', error)
    }
  }
}
