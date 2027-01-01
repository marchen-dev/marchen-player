import { providerHistoryKey } from '@marchen-dev/shared/media'
import { MediaSourceError } from '@marchen-dev/shared/media-sources'
import { db } from '@renderer/database/db'
import { releaseRemoteImport } from '@renderer/services/media/remote-handoff'
import { describe, expect, it, vi } from 'vitest'
import { importProviderVideo } from '../adapters/provider-importer'

const mocks = vi.hoisted(() => ({ get: vi.fn(), remove: vi.fn(), open: vi.fn() }))
vi.mock('@renderer/database/db', () => ({
  db: {
    history: { get: mocks.get, delete: mocks.remove },
    library: { get: vi.fn(), update: vi.fn() },
    transaction: async (...args: unknown[]) => (args.at(-1) as () => Promise<void>)(),
  },
}))
vi.mock('@renderer/services/media/provider-source', () => ({ openProviderSource: mocks.open }))
vi.mock('@renderer/components/ui/toast', () => ({ toast: vi.fn() }))

const bytes = new Uint8Array([1, 2, 3])
const range = (size = 3) => ({
  size,
  name: '[Sub] Frieren - 01.mkv',
  kind: 'jellyfin' as const,
  read: vi.fn(async () => bytes),
  close: vi.fn(),
})

describe('媒体源条目导入', () => {
  it('使用确定性主键，文件名来自来源，不保存播放地址', async () => {
    mocks.get.mockResolvedValue(undefined)
    mocks.open.mockResolvedValueOnce(range())
    const result = await importProviderVideo('src-1', 'item-1')
    expect(result.hash).toBe(providerHistoryKey('src-1', 'item-1'))
    expect(result.name).toBe('[Sub] Frieren - 01.mkv')
    expect(result.matchHash).toMatch(/^[a-f0-9]{32}$/)
    expect(result.source).toMatchObject({
      kind: 'provider-item',
      provider: 'jellyfin',
      sourceId: 'src-1',
      itemRef: 'item-1',
    })
    expect(JSON.stringify(result.source)).not.toContain('marchen://')
    releaseRemoteImport(result.source)
  })

  it.each([{ skipDanmakuMatch: true }, { animeId: 1, episodeId: 2 }])(
    '版本一致时省去识别读取 %o',
    async (preference) => {
      mocks.get.mockResolvedValue(undefined)
      const firstRange = { ...range(), versionKey: 'stable' }
      mocks.open.mockResolvedValueOnce(firstRange)
      const first = await importProviderVideo('src-1', 'item-1')
      expect(firstRange.read).toHaveBeenCalledOnce()
      mocks.get.mockResolvedValue({ source: first.source, ...preference })
      const next = { ...range(), versionKey: 'stable' }
      mocks.open.mockResolvedValueOnce(next)
      const again = await importProviderVideo('src-1', 'item-1')
      expect(next.read).not.toHaveBeenCalled()
      expect(again.matchHash).toBe(first.matchHash)
      releaseRemoteImport(first.source)
      releaseRemoteImport(again.source)
    },
  )

  it('未确认匹配、版本缺失、版本变化或大小变化都重新读取', async () => {
    const source = {
      kind: 'provider-item',
      size: 3,
      fingerprint: { algorithm: 'md5-prefix-16m', value: 'old', versionKey: 'v1' },
    }
    for (const [skipDanmakuMatch, versionKey, size] of [
      [false, 'v1', 3],
      [true, undefined, 3],
      [true, 'v2', 3],
      [true, 'v1', 4],
    ] as const) {
      mocks.get.mockResolvedValue({ source, skipDanmakuMatch })
      mocks.remove.mockClear()
      const current = { ...range(size), versionKey }
      mocks.open.mockResolvedValueOnce(current)
      const result = await importProviderVideo('src-1', 'item-1')
      expect(current.read).toHaveBeenCalledOnce()
      expect(mocks.remove).toHaveBeenCalledWith(result.hash)
      releaseRemoteImport(result.source)
    }
  })

  it('内容一致时沿用旧记录', async () => {
    mocks.open.mockImplementation(async () => range())
    mocks.get.mockResolvedValue(undefined)
    const first = await importProviderVideo('src-1', 'item-1')
    mocks.get.mockResolvedValue({ source: first.source })
    mocks.remove.mockClear()
    const again = await importProviderVideo('src-1', 'item-1')
    expect(again.hash).toBe(first.hash)
    expect(mocks.remove).not.toHaveBeenCalled()
    releaseRemoteImport(first.source)
    releaseRemoteImport(again.source)
  })

  it('内容变化时清空旧记录后作为新视频继续', async () => {
    mocks.open.mockImplementation(async () => range())
    mocks.get.mockResolvedValue(undefined)
    const first = await importProviderVideo('src-1', 'item-1')
    mocks.get.mockResolvedValue({
      animeId: 9,
      source: { ...first.source, fingerprint: { algorithm: 'md5-prefix-16m', value: 'other' } },
    })
    vi.mocked(db.library.get).mockResolvedValueOnce({
      episodes: [{ episodeId: 1, fileHash: first.hash }, { episodeId: 2, fileHash: 'keep' }],
    })
    mocks.remove.mockClear()
    const changed = await importProviderVideo('src-1', 'item-1')
    expect(mocks.remove).toHaveBeenCalledWith(first.hash)
    expect(changed.hash).toBe(first.hash)
    expect(db.library.update).toHaveBeenCalledWith(9, {
      episodes: [{ episodeId: 1, fileHash: undefined }, { episodeId: 2, fileHash: 'keep' }],
    })
    mocks.get.mockResolvedValue({ source: { ...first.source, size: 99 } })
    mocks.remove.mockClear()
    releaseRemoteImport(changed.source)
    const resized = await importProviderVideo('src-1', 'item-1')
    expect(mocks.remove).toHaveBeenCalledOnce()
    releaseRemoteImport(first.source)
    releaseRemoteImport(resized.source)
  })

  it('内容变化且没读到新指纹时，不沿用旧指纹，下次读到指纹也不会再误删', async () => {
    mocks.open.mockImplementation(async () => range())
    mocks.get.mockResolvedValue(undefined)
    const first = await importProviderVideo('src-1', 'item-1')
    // 服务器换成了更大的文件，这次识别前缀读取失败，拿不到新指纹
    const unread = { ...range(99), read: vi.fn(async () => Promise.reject(new Error('timeout'))) }
    mocks.open.mockResolvedValueOnce(unread)
    mocks.get.mockResolvedValue({ source: first.source })
    const replaced = await importProviderVideo('src-1', 'item-1')
    expect(replaced.source).toMatchObject({ kind: 'provider-item', fingerprint: undefined })
    // 下次打开同一个新文件，读到了指纹：大小一致且旧记录没有指纹，不能再判为变化
    mocks.open.mockResolvedValueOnce(range(99))
    mocks.get.mockResolvedValue({ source: replaced.source })
    mocks.remove.mockClear()
    const reopened = await importProviderVideo('src-1', 'item-1')
    expect(mocks.remove).not.toHaveBeenCalled()
    releaseRemoteImport(first.source)
    releaseRemoteImport(replaced.source)
    releaseRemoteImport(reopened.source)
  })

  it('打开失败保留稳定错误码', async () => {
    mocks.open.mockRejectedValueOnce(new MediaSourceError('source_removed'))
    await expect(importProviderVideo('gone', 'item')).rejects.toMatchObject({
      code: 'source_removed',
    })
  })
})

it('优先播放下相同强版本和大小可复用上次未匹配的指纹', async () => {
  const current = { ...range(), versionKey: 'stable' }
  mocks.get.mockResolvedValue({
    source: {
      kind: 'provider-item',
      size: 3,
      fingerprint: { versionKey: 'stable', value: 'a'.repeat(32) },
    },
  })
  mocks.open.mockResolvedValueOnce(current)
  const video = await importProviderVideo('a', 'b', undefined, true)
  expect(video.matchHash).toBe('a'.repeat(32))
  expect(current.read).not.toHaveBeenCalled()
  releaseRemoteImport(video.source)
})

it('未完成指纹的历史版本无法确认时不消费旧进度，也不删除原记录', async () => {
  mocks.get.mockResolvedValue({
    source: { kind: 'provider-item', size: 3, pendingVersionKey: 'old' },
  })
  mocks.remove.mockClear()
  mocks.open.mockResolvedValueOnce({ ...range(), versionKey: 'new' })
  await expect(importProviderVideo('a', 'b', undefined, true)).rejects.toMatchObject({
    code: 'content_changed',
  })
  expect(mocks.remove).not.toHaveBeenCalled()
})
