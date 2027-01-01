import type { DB_Library } from '@renderer/database/schemas/library'
import { db } from '@renderer/database/db'
import { recoverWatchMarkers } from '@renderer/database/lib/library-playback'
import { markEpisodeStarted, upsertLibraryEntry } from '@renderer/database/lib/library-writer'
import { apiClient } from '@renderer/request'
import { historyStore } from '@renderer/services/player-loading/adapters/history-store'
import { beforeEach, expect, it, vi } from 'vitest'

vi.mock('@renderer/database/db', () => ({
  db: {
    transaction: async (...args: unknown[]) => (args.at(-1) as () => Promise<void>)(),
    history: { get: vi.fn(), update: vi.fn(), add: vi.fn() },
    library: { get: vi.fn(), update: vi.fn(), put: vi.fn() },
  },
}))
vi.mock('@renderer/lib/i18n', () => ({ t: vi.fn() }))
vi.mock('@renderer/request', () => ({
  apiClient: { bangumi: { getBangumiDetailById: vi.fn() } },
}))
vi.mock('@renderer/services/library/artwork-sync', () => ({ requestArtwork: vi.fn() }))

const episodes = [1, 2, 3].map((episodeId) => ({
  episodeId,
  fileHash: String(episodeId),
  episodeNumber: episodeId,
  title: '',
  airDate: '',
}))
const playback = episodes.map(({ fileHash }) => ({
  hash: fileHash,
  kind: 'provider-item',
  sourceId: 'nas',
  progress: 50,
  duration: 100,
}))
const show = { animeId: 1, episodes, lastWatchedAt: '' } as DB_Library

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(db.library.get).mockResolvedValue(show)
})

it('只恢复最新的有效剧集，忽略已经重新匹配的历史', async () => {
  const record = { animeId: 1, progress: 50, duration: 100 }
  vi.mocked(db.history.get)
    .mockResolvedValueOnce({ ...record, episodeId: 1, updatedAt: '2027-01-02' })
    .mockResolvedValueOnce({ ...record, episodeId: 2, updatedAt: '2027-01-01' })
    .mockResolvedValueOnce({ ...record, animeId: 2, episodeId: 3, updatedAt: '2027-01-03' })
  await recoverWatchMarkers([show], playback)
  expect(db.library.update).toHaveBeenCalledExactlyOnceWith(1, {
    lastWatchedEpisodeId: 1,
    lastWatchedAt: '2027-01-02',
  })
})

it('未开播、手动重置或事务开始前已有新的观看记录时不回填', async () => {
  await recoverWatchMarkers(
    [show],
    playback.map((row) => ({ ...row, progress: 0 })),
  )
  await recoverWatchMarkers([{ ...show, lastWatchedAt: '2027-01-01' }], playback)
  expect(db.library.get).not.toHaveBeenCalled()
  vi.mocked(db.library.get).mockResolvedValue({ ...show, lastWatchedEpisodeId: 2 })
  await recoverWatchMarkers([show], playback)
  expect(db.history.get).not.toHaveBeenCalled()
  expect(db.library.update).not.toHaveBeenCalled()
})

it('首次入库请求返回前切集，旧会话不能覆盖新标记', async () => {
  let current = true
  vi.mocked(db.library.get).mockResolvedValue(undefined)
  vi.mocked(apiClient.bangumi.getBangumiDetailById).mockImplementation(async () => {
    current = false
    return {} as Awaited<ReturnType<typeof apiClient.bangumi.getBangumiDetailById>>
  })
  await markEpisodeStarted(1, 1, '1', () => current)
  expect(apiClient.bangumi.getBangumiDetailById).toHaveBeenCalledOnce()
  expect(db.library.update).not.toHaveBeenCalled()
})

it('同番改集时仅目标剧集保留文件，已有的观看标记跟随移动', async () => {
  vi.mocked(db.history.get).mockResolvedValue({ animeId: 1, episodeId: 1 })
  vi.mocked(db.library.get).mockResolvedValue({ ...show, lastWatchedEpisodeId: 1 })
  await historyStore.save({ hash: '1', animeId: 1, episodeId: 2 })
  expect(db.library.update).toHaveBeenCalledExactlyOnceWith(1, {
    episodes: [
      { ...episodes[0], fileHash: undefined },
      { ...episodes[1], fileHash: '1' },
      episodes[2],
    ],
    lastWatchedEpisodeId: 2,
  })
  expect(apiClient.bangumi.getBangumiDetailById).not.toHaveBeenCalled()
})

it('跨番改集解除旧关联，迟到的旧详情和旧开播通知不能重新写回', async () => {
  vi.mocked(db.history.get)
    .mockResolvedValueOnce({ animeId: 1, episodeId: 1 })
    .mockResolvedValue({ animeId: 2, episodeId: 4 })
  vi.mocked(db.library.get)
    .mockResolvedValueOnce(show)
    .mockResolvedValue({
      ...show,
      animeId: 2,
      episodes: [{ ...episodes[0], episodeId: 4, fileHash: undefined }],
    })
  const detail = { bangumi: { animeId: 1 } } as Awaited<
    ReturnType<typeof apiClient.bangumi.getBangumiDetailById>
  >
  vi.mocked(apiClient.bangumi.getBangumiDetailById).mockResolvedValue(detail)
  await historyStore.save({ hash: '1', animeId: 2, episodeId: 4 })
  expect(db.library.update).toHaveBeenNthCalledWith(1, 1, {
    episodes: [{ ...episodes[0], fileHash: undefined }, episodes[1], episodes[2]],
  })
  expect(db.library.update).toHaveBeenNthCalledWith(2, 2, {
    episodes: [{ ...episodes[0], episodeId: 4, fileHash: '1' }],
  })
  await upsertLibraryEntry(detail, 1, '1')
  await markEpisodeStarted(1, 1, '1', () => true)
  expect(db.library.put).not.toHaveBeenCalled()
  expect(db.library.update).toHaveBeenCalledTimes(2)
})

it('删除后到达的无来源重匹配不能新建播放记录', async () => {
  await historyStore.save({ hash: 'deleted', animeId: 1, episodeId: 2 })
  expect(db.history.add).not.toHaveBeenCalled()
  expect(db.library.update).not.toHaveBeenCalled()
})
