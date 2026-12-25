import type { BangumiDetailResponseModel } from '@renderer/request/models/bangumi'
import type { DB_Library, DB_LibraryEpisode } from '../schemas/library'
import { parseTmdb, tmdbKey } from '@renderer/services/library/artwork'

/**
 * 从 episodeTitle 中去掉 "第X话 " 前缀，只保留纯标题
 */
function parseEpisodeTitle(episodeTitle: string): string {
  return episodeTitle.replace(/^第\d+话\s*/, '')
}

/**
 * 判断 episodeNumber 是否为纯数字（正片）
 */
function isRegularEpisode(episodeNumber: string): boolean {
  return /^\d+$/.test(episodeNumber)
}

/**
 * 从 bangumi API 响应中提取 library 表需要的集数列表
 */
function extractEpisodes(
  bangumiEpisodes: BangumiDetailResponseModel['bangumi']['episodes'],
): DB_LibraryEpisode[] {
  return bangumiEpisodes
    .filter((ep) => isRegularEpisode(ep.episodeNumber))
    .map((ep) => ({
      episodeId: ep.episodeId,
      episodeNumber: Number(ep.episodeNumber),
      title: parseEpisodeTitle(ep.episodeTitle),
      airDate: ep.airDate,
    }))
}

export function mergeLibraryMetadata(
  existing: DB_Library | undefined,
  detail: BangumiDetailResponseModel,
): DB_Library {
  const { bangumi: b } = detail
  if (
    detail.success === false ||
    detail.errorCode ||
    !b?.animeId ||
    (existing && existing.animeId !== b.animeId)
  )
    throw new Error('番剧详情无效')
  const now = new Date().toISOString()
  const tmdb = parseTmdb(b.onlineDatabases) ?? existing?.externalIds?.tmdb
  const changed = tmdbKey(tmdb) !== tmdbKey(existing?.externalIds?.tmdb)
  const merged = new Map((existing?.episodes ?? []).map((ep) => [ep.episodeId, { ...ep }]))
  for (const ep of extractEpisodes(b.episodes ?? [])) {
    const old = merged.get(ep.episodeId)
    merged.set(ep.episodeId, {
      ...old,
      ...ep,
      stillPath: old?.episodeNumber === ep.episodeNumber ? old.stillPath : undefined,
    })
  }
  const episodes = [...merged.values()].sort((a, b) => a.episodeNumber - b.episodeNumber)
  if (changed) for (const ep of episodes) delete ep.stillPath
  const newEpisodes = episodes.length !== existing?.episodes.length
  return {
    addedAt: now,
    lastWatchedAt: '',
    watchedEpisodeIds: [],
    ...existing,
    animeId: b.animeId,
    title: b.animeTitle || existing?.title || '',
    imageUrl: b.imageUrl || existing?.imageUrl || '',
    type: b.type,
    typeDescription: b.typeDescription,
    rating: b.rating || 0,
    summary: b.summary || existing?.summary || '',
    totalEpisodes: episodes.length,
    airDate: episodes[0]?.airDate || existing?.airDate || '',
    isOnAir: b.isOnAir,
    tags: b.tags?.slice(0, 8).map((t) => t.name) ?? [],
    intro: b.metadata?.join(' / ') || '',
    episodes,
    externalIds: { tmdb },
    metadataUpdatedAt: now,
    artwork: changed
      ? undefined
      : newEpisodes
        ? { ...existing?.artwork, seasonCheckedAt: undefined }
        : existing?.artwork,
  }
}
