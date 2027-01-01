import type { RemoteMediaSource } from '@marchen-dev/shared/media'
import { expect, it, vi } from 'vitest'
import { openPlaybackResource } from '../../player-runtime/platform/media-resource'
import { releaseRemoteImport, retainRemoteImport } from '../remote-handoff'
const mocks = vi.hoisted(() => ({
  open: vi.fn(),
  control: vi.fn(async () => {}),
  range: vi.fn(async () => ({ size: 32, read: vi.fn() })),
}))
vi.mock('@renderer/lib/client', () => ({
  ipcClient: { player: { remotePlayback: mocks.control } },
}))
vi.mock('../range-source', () => ({ openRangeSource: mocks.range }))
vi.mock('../remote-source', () => ({ openRemoteSource: mocks.open }))

it('缩略图独立打开不领取导入租约，主播放随后仍能复用', async () => {
  const source: RemoteMediaSource = {
    kind: 'remote-url',
    hash: 'remote:test',
    name: 'a.mkv',
    size: 32,
    url: 'https://example.com/a',
  }
  const resource = (url: string) => ({
    size: 32,
    name: 'a.mkv',
    fingerprint: vi.fn(),
    read: vi.fn(),
    close: vi.fn(),
    internal: true,
    nativeUrl: url,
  })
  const imported = resource('marchen://media/imported')
  const thumbnail = resource('marchen://media/thumbnail')
  retainRemoteImport(source, imported)
  mocks.open.mockResolvedValueOnce(thumbnail)
  const auxiliary = await openPlaybackResource(source, new AbortController().signal)
  auxiliary.close()
  expect(imported.close).not.toHaveBeenCalled()
  const primary = await openPlaybackResource(source, new AbortController().signal, true)
  expect(primary.url).toBe(imported.nativeUrl)
  expect(mocks.open).toHaveBeenCalledTimes(1)
  releaseRemoteImport(source)
  expect(imported.close).not.toHaveBeenCalled()
  const borrowed = await openPlaybackResource(source, new AbortController().signal)
  expect(borrowed.url).toBe('marchen://media/imported?aux')
  expect(mocks.open).toHaveBeenCalledTimes(1)
  expect(mocks.control).toHaveBeenCalledWith({ id: 'imported' })
  primary.close()
  expect(imported.close).not.toHaveBeenCalled()
  borrowed.close()
  expect(mocks.control).toHaveBeenCalledWith({ id: 'imported', intent: null })
  expect(imported.close).toHaveBeenCalledOnce()
})

it('重连跳过失效租约，即使大小相同也要重新核对已有指纹', async () => {
  const source: RemoteMediaSource = {
    kind: 'remote-url',
    hash: 'remote:reconnect',
    size: 4,
    name: 'x.mkv',
    url: 'https://example.com/x',
    fingerprint: { algorithm: 'md5-prefix-16m', value: 'changed' },
  }
  const stale = {
    size: 4,
    name: 'x.mkv',
    nativeUrl: 'marchen://media/stale',
    internal: true as const,
    fingerprint: vi.fn(),
    read: vi.fn(),
    close: vi.fn(),
  }
  const fresh = {
    ...stale,
    nativeUrl: 'marchen://media/fresh',
    read: vi.fn(async () => new Uint8Array(4)),
    close: vi.fn(),
  }
  retainRemoteImport(source, stale)
  mocks.open.mockResolvedValueOnce(fresh)
  await expect(
    openPlaybackResource(source, new AbortController().signal, 'renew'),
  ).rejects.toMatchObject({ code: 'changed' })
  expect(stale.close).toHaveBeenCalledOnce()
  expect(stale.read).not.toHaveBeenCalled()
  expect(fresh.read).toHaveBeenCalledOnce()
  expect(fresh.close).toHaveBeenCalledOnce()
})
