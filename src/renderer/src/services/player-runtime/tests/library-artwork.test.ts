import type { BangumiDetailResponseModel } from '@renderer/request/models/bangumi'
import type { TmdbSeason } from '@renderer/request/models/tmdb'
import { mergeLibraryMetadata } from '@renderer/database/lib/library-metadata'
import { imageUrl, mapStills, parseTmdb } from '@renderer/services/library/artwork'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@renderer/database/db', () => ({ db: {} }))
vi.mock('@renderer/request', () => ({ apiClient: {} }))
const link = (path: string) => [{ name: 'TMDB', url: `https://www.themoviedb.org/${path}` }]
const ref = { type: 'tv', id: 9, season: 2 } as const
const episodes = [1, 2, 3, 4].map((n) => ({
  episodeId: 100 + n,
  episodeNumber: n,
  title: '',
  airDate: `2026-10-0${n}`,
  fileHash: `hash-${n}`,
}))
const season: TmdbSeason = {
  ...ref,
  posterPath: null,
  episodes: episodes.map((ep) => ({ ...ep, stillPath: `/s${ep.episodeNumber}.jpg` })),
}
function metadata(season: number) {
  return {
    success: true,
    bangumi: {
      animeId: 123,
      animeTitle: 'Title',
      type: 'tv',
      onlineDatabases: link(`tv/9/season/${season}`),
      episodes: episodes.map((ep) => ({
        ...ep,
        episodeNumber: String(ep.episodeNumber),
        episodeTitle: 'Title',
      })),
    },
  } as unknown as BangumiDetailResponseModel
}
describe('影视库 TMDB 关联', () => {
  it('只允许官方地址和固定 CDN 下的相对图片路径', () => {
    expect(parseTmdb(link('tv/9/season/2'))).toEqual(ref)
    expect(parseTmdb(link('movie/65'))).toEqual({ type: 'movie', id: 65 })
    expect(parseTmdb(link('movie/65/season/1'))).toBeUndefined()
    expect(
      parseTmdb([{ name: 'TMDB', url: 'https://www.themoviedb.org.invalid/tv/9' }]),
    ).toBeUndefined()
    expect(imageUrl('/art.jpg', 'w1280')).toBe('https://image.tmdb.org/t/p/w1280/art.jpg')
    expect(imageUrl('//other.test/art.jpg', 'w1280')).toBeUndefined()
  })
  it('按集号映射，保留缺集，不接受冲突季、日期或重复集号', () => {
    const result = mapStills(episodes, ref, {
      ...season,
      episodes: [
        season.episodes[3],
        season.episodes[0],
        season.episodes[0],
        { ...season.episodes[1], airDate: '2026-11-11' },
      ],
    })
    expect(result.map((ep) => ep.stillPath)).toEqual([undefined, undefined, undefined, '/s4.jpg'])
    expect(mapStills(episodes, { ...ref, season: 1 }, season)).toBe(episodes)
    expect(mapStills(episodes, { ...ref, season: undefined }, season)).toBe(episodes)
  })
  it('仅在其余集的编号、日期和总数一致时接受提前不到一周的首集', () => {
    const early = [{ ...episodes[0], airDate: '2026-09-27' }, ...episodes.slice(1)]
    expect(mapStills(early, ref, season)[0].stillPath).toBe('/s1.jpg')
    expect(mapStills(early.slice(0, 3), ref, season)[0].stillPath).toBeUndefined()
    expect(
      mapStills([...early.slice(0, 3), { ...early[3], airDate: '2026-09-01' }], ref, season)[0]
        .stillPath,
    ).toBeUndefined()
  })
  it('旧库合并保留文件和进度，换季清除旧图，不修改原对象', () => {
    const item = mergeLibraryMetadata(undefined, metadata(2))
    item.episodes = [{ ...episodes[0], stillPath: '/old.jpg' }]
    item.artwork = { posterPath: '/poster.jpg', seasonCheckedAt: 'yesterday' }
    item.lastWatchedEpisodeId = 101
    item.watchedEpisodeIds = [101]
    const same = mergeLibraryMetadata(item, metadata(2))
    expect(same.episodes).toHaveLength(4)
    expect(same.episodes[0].fileHash).toBe('hash-1')
    expect(same.episodes[0].stillPath).toBe('/old.jpg')
    expect(same.artwork?.seasonCheckedAt).toBeUndefined()
    const changed = mergeLibraryMetadata(item, metadata(3))
    expect(changed.artwork).toBeUndefined()
    expect(changed.episodes[0].stillPath).toBeUndefined()
    expect(changed.lastWatchedEpisodeId).toBe(101)
    expect(changed.watchedEpisodeIds).toEqual([101])
    expect(item.episodes[0].stillPath).toBe('/old.jpg')
  })
})
