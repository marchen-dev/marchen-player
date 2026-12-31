import type { DB_Library } from '@renderer/database/schemas/library'
import {
  continueEpisode,
  episodeName,
  filterLibrary,
  firstPlayable,
  libraryRows,
  playbackPosition,
  preferGallery,
  summaryLine,
} from '@renderer/page/library/selectors'
import { dominantHue } from '@renderer/services/library/artwork'
import { describe, expect, it } from 'vitest'

function show(changes: Partial<DB_Library> = {}): DB_Library {
  return {
    animeId: 1,
    title: 'Series 1',
    totalEpisodes: 26,
    airDate: '',
    type: 'tv',
    typeDescription: '',
    tags: [],
    intro: '',
    rating: 0,
    summary: '',
    imageUrl: '',
    isOnAir: false,
    addedAt: '2026-01-01',
    lastWatchedAt: '',
    episodes: Array.from({ length: 26 }, (_, i) => ({
      episodeNumber: i + 1,
      episodeId: i + 1,
      airDate: '',
      title: '',
      fileHash: i === 2 ? undefined : `file-${i}`,
    })),
    ...changes,
  }
}
describe('影视库', () => {
  it('重看时优先当前进度，播完只允许连续的下一集', () => {
    const item = show({ lastWatchedEpisodeId: 1 })
    const progress = new Map([['file-0', { progress: 89, duration: 100 }]])
    expect(continueEpisode(item, progress)?.episodeNumber).toBe(1)
    progress.get('file-0')!.progress = 90
    expect(continueEpisode(item, progress)?.episodeNumber).toBe(2)
    progress.set('file-1', { progress: 95, duration: 100 })
    expect(continueEpisode(show({ lastWatchedEpisodeId: 2 }), progress)?.episodeNumber).toBe(2)
    expect(continueEpisode(item, progress)?.episodeNumber).toBe(1)
    progress.get('file-0')!.progress = 100
    expect(continueEpisode(item, progress)).toBeUndefined()
    expect(firstPlayable(show({ episodes: [] }))).toBeUndefined()
    expect(continueEpisode(show(), progress)).toBeUndefined()
    expect(
      continueEpisode(
        show({ totalEpisodes: 1, lastWatchedEpisodeId: 1, episodes: show().episodes.slice(0, 1) }),
        progress,
      ),
    ).toBeUndefined()
  })
  it('搜索和自然排序覆盖超过 50 部的影视库，不修改原始列表', () => {
    const items = Array.from({ length: 62 }, (_, i) => show({ title: `Series ${62 - i}` }))
    expect(filterLibrary(items, ' SERIES ', 'name', 'en')[1].title).toBe('Series 2')
    expect(filterLibrary(items, 'Series 1', 'name', 'en')).toHaveLength(11)
    expect(items[0].title).toBe('Series 62')
  })
  it('展示有时长的实际进度，包括片尾', () => {
    expect(playbackPosition({ progress: 0, duration: 100 })).toBeUndefined()
    expect(playbackPosition({ progress: 10, duration: 0 })).toBeUndefined()
    expect(playbackPosition({ progress: 90, duration: 100 })?.progress).toBe(90)
    expect(playbackPosition({ progress: 100, duration: 100 })?.progress).toBe(100)
    expect(playbackPosition({ progress: 89, duration: 100 })?.progress).toBe(89)
  })
  it('仅可播放按当前分段有无图片决定卡片布局，全部仍要求七成覆盖率', () => {
    expect(preferGallery(2, 1, true)).toBe(true)
    expect(preferGallery(2, 1, false)).toBe(false)
    expect(preferGallery(100, 1, true)).toBe(true)
    expect(preferGallery(100, 0, true)).toBe(false)
    expect(preferGallery(0, 0, true)).toBe(false)
    expect(preferGallery(10, 6)).toBe(false)
    expect(preferGallery(10, 7)).toBe(true)
  })
  it('隐藏重复集号，截取首句概要', () => {
    expect(episodeName('第 11 话')).toBe('')
    expect(episodeName('Weak Square')).toBe('Weak Square')
    expect(summaryLine('这是概要的第一句话。第二句话。')).toBe('这是概要的第一句话。')
  })
  it('环境色忽略灰度画面并识别蓝色', () => {
    expect(dominantHue(new Uint8ClampedArray([140, 140, 140, 255]), 1)).toBeUndefined()
    expect(dominantHue(new Uint8ClampedArray([0, 0, 255, 255]), 1)).toBe(240)
  })
})

it('索引驱动续播并排除已移除媒体源、已删除文件', () => {
  const item = show({ lastWatchedEpisodeId: 4 })
  const records = [
    { hash: 'file-3', kind: 'electron-file', progress: 95, duration: 100 },
    { hash: 'file-4', kind: 'provider-item', sourceId: 'nas', progress: 5, duration: 100 },
  ]
  const connected = libraryRows([item], records, 'zh-CN', new Set(['nas']))
  expect(connected.watching[0]).toMatchObject({
    source: 'mixed',
    next: { episodeId: 5 },
    position: { progress: 5 },
  })
  const removed = libraryRows([item], records, 'zh-CN', new Set())
  expect(removed.watching[0]).toMatchObject({
    source: 'local',
    next: { episodeId: 4 },
    position: { progress: 95 },
  })
  expect(removed.all[0].item.episodes[4].fileHash).toBeUndefined()
  expect(libraryRows([item], [], 'zh-CN').all[0].next).toBeUndefined()
})
