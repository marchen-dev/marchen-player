import type { DB_Library, DB_LibraryEpisode } from '@renderer/database/schemas/library'
import type { TmdbRef, TmdbSeason } from '@renderer/request/models/tmdb'

import { artworkSource } from '@marchen-dev/shared/constants/protocol'

// 数据库和取色缓存始终使用原始 URL，只在展示和解码时改写。
export function artworkSrc(src: string) {
  return typeof window !== 'undefined' && window.electron && artworkSource(src)
    ? `marchen://artwork/?src=${encodeURIComponent(src)}`
    : src
}

export function parseTmdb(links?: { name: string; url: string }[]): TmdbRef | undefined {
  for (const link of links ?? []) {
    if (link.name !== 'TMDB') continue
    const m =
      /^https:\/\/(?:www\.)?themoviedb\.org\/(tv|movie)\/([1-9]\d{0,8})(?:\/season\/([1-9]\d{0,3}))?\/?$/.exec(
        link.url,
      )
    if (!m) continue
    const id = Number(m[2])
    if (m[1] === 'tv') return { type: 'tv', id, season: m[3] ? Number(m[3]) : undefined }
    if (!m[3]) return { type: 'movie', id }
  }
  return undefined
}
export const tmdbKey = (ref?: TmdbRef) =>
  ref ? `${ref.type}/${ref.id}/${ref.type === 'tv' ? (ref.season ?? '') : ''}` : ''
export function imageUrl(path: string | null | undefined, size: 'w1280' | 'w500' | 'w300') {
  return path && /^\/[\w-]{1,120}\.(?:jpg|png|webp)$/.test(path)
    ? `https://image.tmdb.org/t/p/${size}${path}`
    : undefined
}

// 只按明确的季和集号关联。跨时区允许一天误差，缺失、重复、冲突都不猜集号。
export function mapStills(episodes: DB_LibraryEpisode[], ref: TmdbRef, season: TmdbSeason) {
  if (ref.type !== 'tv' || !ref.season || season.id !== ref.id || season.season !== ref.season)
    return episodes
  const byNumber = new Map<number, TmdbSeason['episodes'][number] | null>()
  for (const ep of season.episodes)
    byNumber.set(ep.episodeNumber, byNumber.has(ep.episodeNumber) ? null : ep)
  const seen = new Set<number>()
  const duplicate = new Set<number>()
  for (const ep of episodes) {
    if (seen.has(ep.episodeNumber)) duplicate.add(ep.episodeNumber)
    seen.add(ep.episodeNumber)
  }
  const dateGap = (ep: DB_LibraryEpisode) => {
    const date = byNumber.get(ep.episodeNumber)?.airDate
    return Math.abs(Date.parse(ep.airDate?.slice(0, 10)) - Date.parse(date ?? '')) / 86400000
  }
  // 有的首集有先行上映日期。仅在其余所有集号与日期均吻合时容许首集提前不到一周。
  const earlyPremiere =
    episodes.length >= 4 &&
    season.episodes.length === episodes.length &&
    duplicate.size === 0 &&
    episodes.every((ep) => ep.episodeNumber === 1 || dateGap(ep) <= 1)
  return episodes.map((ep) => {
    const remote = byNumber.get(ep.episodeNumber)
    if (!remote || duplicate.has(ep.episodeNumber)) return ep
    const delta = dateGap(ep)
    const premiere =
      earlyPremiere &&
      ep.episodeNumber === 1 &&
      delta < 7 &&
      ep.airDate.slice(0, 10) < (remote.airDate ?? '')
    if (delta > 1 && !premiere) return { ...ep, stillPath: undefined }
    return imageUrl(remote.stillPath, 'w300') ? { ...ep, stillPath: remote.stillPath! } : ep
  })
}

export function posterSources(item: DB_Library) {
  return [
    imageUrl(item.artwork?.seasonPosterPath, 'w500'),
    imageUrl(item.artwork?.posterPath, 'w500'),
    item.imageUrl,
  ]
}

// 对低分辨率采样图按色相分桶，略偏重画面边缘，避免人物肤色主导背景。
export function dominantHue(pixels: Uint8ClampedArray, width: number) {
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, total: 0 }))
  const height = pixels.length / 4 / width
  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i] / 255
    const g = pixels[i + 1] / 255
    const b = pixels[i + 2] / 255
    const hi = Math.max(r, g, b)
    const lo = Math.min(r, g, b)
    const chroma = hi - lo
    const light = (hi + lo) / 2
    if (light < 0.08 || light > 0.94 || chroma < 0.035) continue
    const hue =
      (60 * (hi === r ? (g - b) / chroma : hi === g ? 2 + (b - r) / chroma : 4 + (r - g) / chroma) +
        360) %
      360
    const x = ((i / 4) % width) / width
    const y = Math.floor(i / 4 / width) / height
    const edge = x < 0.17 || x > 0.83 || y < 0.12 || y > 0.88
    const weight =
      chroma ** 0.65 *
      (1 - Math.abs(light - 0.52)) *
      (edge ? 2.6 : 1) *
      (hue > 12 && hue < 49 ? 0.26 : 1)
    const bin = bins[Math.floor(hue / 15)]
    bin.weight += weight
    bin.total += hue * weight
  }
  const best = bins.reduce((a, b) => (a.weight >= b.weight ? a : b))
  return best.weight ? Math.round(best.total / best.weight) : undefined
}
