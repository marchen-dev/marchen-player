import type { DB_Library } from '@renderer/database/schemas/library'
import { db } from '@renderer/database/db'
import { readPlayback, readThumbnails } from '@renderer/database/lib/library-playback'
import queryClient from '@renderer/lib/query-client'
import { preloadLibrary } from '@renderer/page/library/preview'
import {
  cachedFirstScene,
  cachedOverview,
  cachedThumbnails,
  cancelLibraryPreview,
  clearLibraryThumbnails,
  rememberFirstScene,
  rememberThumbnails,
} from '@renderer/services/library/preview-cache'
import { afterEach, expect, it, vi } from 'vitest'

vi.mock('@renderer/database/db', () => ({ db: { library: { toArray: vi.fn() } } }))
vi.mock('@renderer/database/lib/library-playback', () => ({
  readPlayback: vi.fn(),
  readThumbnails: vi.fn(),
}))
vi.mock('@renderer/lib/i18n', () => ({ i18n: { language: 'zh-CN' } }))
vi.mock('@renderer/services/telemetry/operational-errors', () => ({
  reportOperationalError: vi.fn(),
}))
vi.mock('@renderer/services/library/scenes', () => ({
  backdropUrl: () => undefined,
  decodeScene: async (src: string) => ({ src, hue: 1 }),
}))

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('悬停只批量读前十二张继续观看卡，首屏之外不主动解码', async () => {
  const decoded: string[] = []
  vi.stubGlobal(
    'Image',
    class {
      src = ''
      async decode() {
        decoded.push(this.src)
      }
    },
  )
  const shows = Array.from({ length: 20 }, (_, i) => ({
    animeId: i + 1,
    imageUrl: `poster-${i}`,
    addedAt: '2026-01-01',
    lastWatchedAt: '2026-01-01',
    lastWatchedEpisodeId: i + 1,
    episodes: [{ episodeId: i + 1, fileHash: `file-${i}` }],
  })) as DB_Library[]
  vi.mocked(db.library.toArray).mockResolvedValue(shows)
  vi.mocked(readPlayback).mockResolvedValue(
    shows.map((_, i) => ({
      hash: `file-${i}`,
      kind: 'electron-file',
      duration: 100,
      progress: 50,
    })),
  )
  vi.mocked(readThumbnails).mockImplementation(
    async (hashes) => new Map(hashes.map((hash) => [hash, `image-${hash}`])),
  )
  await preloadLibrary()
  expect(readThumbnails).toHaveBeenCalledOnce()
  expect(readThumbnails).toHaveBeenCalledWith(Array.from({ length: 12 }, (_, i) => `file-${i}`))
  expect(cachedOverview()?.shows).toHaveLength(20)
  expect(cachedThumbnails()?.size).toBe(12)
  expect(cachedFirstScene('file-0')?.src).toBe('image-file-0')
  expect(decoded).toContain('image-file-4')
  expect(decoded).not.toContain('image-file-5')
  expect(decoded).toContain('poster-6')
  expect(decoded).not.toContain('poster-7')
})

it('截图被替换或清除后，不复用旧横幅，缺图与未查图区分', () => {
  rememberThumbnails(
    new Map([
      ['a', 'old'],
      ['b', null],
    ]),
  )
  rememberFirstScene('a', { src: 'old' })
  expect(cachedFirstScene('a')?.src).toBe('old')
  expect(cachedThumbnails()?.get('b')).toBeNull()
  expect(cachedThumbnails()?.get('c')).toBeUndefined()
  rememberThumbnails(new Map([['a', 'new']]))
  rememberFirstScene('a', { src: 'old' })
  expect(cachedFirstScene('a')).toBeUndefined()
  clearLibraryThumbnails()
  expect(cachedThumbnails()).toBeUndefined()
})

it('超出预算的截图不常驻，也不挤掉后面的小图', () => {
  rememberThumbnails(
    new Map([
      ['large', 'x'.repeat(5 * 1024 * 1024)],
      ['small', 'small'],
    ]),
  )
  expect([...cachedThumbnails()!]).toEqual([['small', 'small']])
})

it('页面接管后旧的悬停查询不能回写列表', async () => {
  vi.mocked(db.library.toArray).mockResolvedValue([])
  vi.mocked(readPlayback).mockResolvedValue([])
  const task = preloadLibrary()
  cancelLibraryPreview()
  await task
  expect(cachedOverview()).toBeUndefined()
  expect(readThumbnails).not.toHaveBeenCalled()
})
