import type { DB_Library } from '@renderer/database/schemas/library'
import { db } from '@renderer/database/db'
import { mergeLibraryMetadata } from '@renderer/database/lib/library-metadata'
import { apiClient } from '@renderer/request'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { imageUrl, mapStills, tmdbKey } from './artwork'
import { loadBackdrop, loadPoster } from './scenes'

const hour = 3600000
const day = 24 * hour
const expired = (time: string | undefined, ttl: number) =>
  !time || !(Date.parse(time) + ttl > Date.now())
const pending = new Map<number, { detail: boolean; warm: boolean }>()
const running = new Set<number>()
const retryAt = new Map<number, number>()
let throttledUntil = 0

// 匹配成功后预取，列表仅登记可见卡片。详情优先，列表和详情共用同一队列，避免重复回源。
export function requestArtwork(id: number, reason: 'visible' | 'detail' | 'match' = 'visible') {
  if (reason === 'visible' && running.has(id)) return
  const job = pending.get(id)
  pending.set(id, {
    detail: reason === 'detail' || !!job?.detail,
    warm: reason === 'match' || !!job?.warm,
  })
  pump()
}
function pump() {
  if (Date.now() < throttledUntil) {
    pending.clear()
    return
  }
  while (running.size < 2) {
    const job =
      [...pending].find(([id, task]) => task.detail && !running.has(id)) ??
      [...pending].find(([id]) => !running.has(id))
    if (!job) return
    const [id, { detail, warm }] = job
    pending.delete(id)
    if ((retryAt.get(id) ?? 0) > Date.now()) {
      continue
    }
    retryAt.delete(id)
    running.add(id)
    void sync(id, detail)
      .then(async () => {
        if (!warm) return
        const item = await db.library.get(id)
        if (!item?.externalIds?.tmdb) return
        void loadBackdrop(item)
        void loadPoster(item)
      })
      .catch((error) => {
        const status = error?.response?.status
        if (status === 429) throttledUntil = Date.now() + 60000
        retryAt.set(id, Date.now() + (status === 404 ? hour : 60000))
        // 网络失败由 API 线路层统一上报。
        if (!status) reportOperationalError('player', 'library.artwork', error, true)
      })
      .finally(() => {
        running.delete(id)
        pump()
      })
  }
}

// 网络等待在事务外，回写前检查原记录、关联和最新进度。
async function update(base: DB_Library, merge: (latest: DB_Library) => DB_Library) {
  return db.transaction('rw', db.library, async () => {
    const latest = await db.library.get(base.animeId)
    if (
      !latest ||
      latest.addedAt !== base.addedAt ||
      latest.metadataUpdatedAt !== base.metadataUpdatedAt ||
      tmdbKey(latest.externalIds?.tmdb) !== tmdbKey(base.externalIds?.tmdb)
    )
      return
    const next = merge(latest)
    await db.library.put(next)
    return next
  })
}

async function sync(id: number, detail: boolean) {
  let item = await db.library.get(id)
  if (!item) return
  if (
    expired(item.metadataUpdatedAt, item.isOnAir && item.externalIds?.tmdb ? 12 * hour : 7 * day)
  ) {
    try {
      const metadata = await apiClient.bangumi.getBangumiDetailById(id)
      item = await update(item, (latest) => mergeLibraryMetadata(latest, metadata))
      if (!item) return
    } catch (error) {
      if (!item?.externalIds?.tmdb) throw error
      reportOperationalError('player', 'library.metadata', error, true)
      retryAt.set(id, Date.now() + 60000)
    }
  }
  const ref = item.externalIds?.tmdb
  if (!ref) return
  const art = item.artwork
  if (expired(art?.checkedAt, art?.backdropPath ? 30 * day : day)) {
    const title = await apiClient.tmdb.title(ref)
    if (title.id !== ref.id || title.type !== ref.type) throw new Error('作品图片关联不一致')
    item = await update(item, (latest) => ({
      ...latest,
      artwork: {
        ...latest.artwork,
        checkedAt: new Date().toISOString(),
        posterPath: imageUrl(title.posterPath, 'w500')
          ? title.posterPath!
          : latest.artwork?.posterPath,
        backdropPath: imageUrl(title.backdropPath, 'w1280')
          ? title.backdropPath!
          : latest.artwork?.backdropPath,
      },
    }))
    if (!item) return
  }
  if (
    !detail ||
    ref.type !== 'tv' ||
    !ref.season ||
    !expired(
      art?.seasonCheckedAt,
      item.isOnAir ? 12 * hour : item.episodes.some((ep) => ep.stillPath) ? 30 * day : day,
    )
  )
    return
  const season = await apiClient.tmdb.season(ref.id, ref.season)
  if (
    season.type !== 'tv' ||
    season.id !== ref.id ||
    season.season !== ref.season ||
    !Array.isArray(season.episodes)
  )
    throw new Error('季度图片关联不一致')
  await update(item, (latest) => ({
    ...latest,
    episodes: mapStills(latest.episodes, ref, season),
    artwork: {
      ...latest.artwork,
      seasonCheckedAt: new Date().toISOString(),
      seasonPosterPath: imageUrl(season.posterPath, 'w500')
        ? season.posterPath!
        : latest.artwork?.seasonPosterPath,
    },
  }))
}
