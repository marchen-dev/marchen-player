import type { DurableMediaSource } from '@marchen-dev/shared/media'
import { providerHistoryKey, SubtitleError } from '@marchen-dev/shared/media'
import { describe, expect, it, vi } from 'vitest'
import { openRangeSource } from '../../media/range-source'
import { createElectronSubtitleCatalogPort } from '../platform/electron'
import { listEmbeddedSubtitles } from '../platform/embedded-catalog'
import { openPlaybackResource } from '../platform/media-resource'
import { readRemoteSubtitleRange } from '../platform/remote-text-catalog'
import { supportsEmbeddedSubtitles } from '../subtitles/source-policy'
import { asText } from './subtitle-track'

const ipc = vi.hoisted(() => ({
  subtitles: vi.fn(),
  readSubtitle: vi.fn(),
  readSubtitleBytes: vi.fn(),
  matchSubtitleFile: vi.fn(),
}))
vi.mock('@renderer/lib/client', () => ({
  ipcClient: {
    player: ipc,
    mediaSources: ipc,
    setting: { getWindowIsFullScreen: async () => false },
  },
  handlers: null,
}))
vi.mock('../platform/media-resource', () => ({ openPlaybackResource: vi.fn() }))
vi.mock('@renderer/services/player-loading/index', () => ({ getPlayerLoadingService: vi.fn() }))
vi.mock('@renderer/features/player/media/frame-queue', () => ({
  mediaFrameQueue: { request: vi.fn() },
}))

const source: DurableMediaSource = {
  kind: 'provider-item',
  hash: providerHistoryKey('s', 'ep'),
  sourceId: 's',
  provider: 'jellyfin',
  itemRef: 'ep',
  name: 'ep.mkv',
  size: 1,
}

it('桌面端按原路径恢复 UTF-16 外挂 ASS，渲染 URL 提供 UTF-8 正文', async () => {
  const content = '[Events]\r\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,你好'
  ipc.readSubtitleBytes.mockResolvedValueOnce({
    ok: 1,
    data: new Uint8Array(Buffer.from(`\uFEFF${content}`, 'utf16le')),
  })
  const catalog = createElectronSubtitleCatalogPort()
  const track = asText(await catalog.restoreExternal('/video/a.ass', 'a.ass'))
  try {
    expect(ipc.readSubtitleBytes).toHaveBeenCalledWith({ path: '/video/a.ass' })
    expect(await (await fetch(track.url)).text()).toBe(content)
  } finally {
    track.release?.()
  }
})

describe('媒体源字幕', () => {
  it('不在本地提取内嵌字幕', async () => {
    expect(supportsEmbeddedSubtitles(source)).toBe(false)
    expect(await listEmbeddedSubtitles(source)).toEqual([])
  })

  it('列出服务端字幕，带稳定的持久化标识；选中后读取正文', async () => {
    ipc.subtitles.mockResolvedValue({
      ok: true,
      value: [{ id: '4', title: 'English', format: 'srt', language: 'eng' }],
    })
    ipc.readSubtitle.mockResolvedValue({
      ok: true,
      value: Buffer.from('\uFEFF1\n00:00:01,000 --> 00:00:02,000\n你好\n', 'utf16le').swap16(),
    })
    const catalog = createElectronSubtitleCatalogPort()
    const [track] = await catalog.list(source)
    expect(track).toMatchObject({
      id: 'provider:4',
      origin: 'external',
      persistenceKey: 'provider:4',
    })
    const resolved = await catalog.resolve(source, track)
    expect(ipc.readSubtitle).toHaveBeenCalledWith({ sourceId: 's', itemRef: 'ep', subtitleId: '4' })
    expect(asText(resolved).persistencePath).toBe('provider:4')
    expect(await (await fetch(asText(resolved).url)).text()).toContain('你好')
    expect(asText(resolved).url).toMatch(/^blob:/)
    resolved.release?.()
  })

  it('列表失败不抛错，字幕读取失败给出提示', async () => {
    ipc.subtitles.mockResolvedValueOnce({ ok: false, code: 'unreachable', message: '无法连接' })
    const catalog = createElectronSubtitleCatalogPort()
    expect(await catalog.list(source)).toEqual([])
    ipc.subtitles.mockResolvedValueOnce({
      ok: true,
      value: [{ id: '2', title: '中文', format: 'ass' }],
    })
    const [track] = await catalog.list(source)
    ipc.readSubtitle.mockResolvedValueOnce({
      ok: false,
      code: 'unreachable',
      message: '无法连接服务器',
    })
    await expect(catalog.resolve(source, track)).rejects.toThrow('无法连接服务器')
    await expect(catalog.restoreExternal('provider:2', '中文')).rejects.toThrow('媒体源字幕')
  })
})

it('桌面端只对 WebDAV 和直链的 Matroska 文件启用按窗口读取', () => {
  const catalog = createElectronSubtitleCatalogPort()
  const dav = { ...source, provider: 'webdav' as const }
  expect(catalog.supportsRemoteText?.(dav)).toBe(true)
  expect(catalog.supportsRemoteText?.({ ...dav, name: 'video.mp4' })).toBe(false)
  expect(catalog.supportsRemoteText?.(source)).toBe(false)
  expect(catalog.supportsRemoteText?.({ ...dav, provider: 'emby' })).toBe(false)
  expect(
    catalog.supportsRemoteText?.({
      kind: 'remote-url',
      name: 'a.MKV',
      url: 'https://example.test/a.MKV',
      size: 5,
      hash: 'a',
    }),
  ).toBe(true)
})

describe('远程字幕分段重试', () => {
  it.each([403, 412, 416, 503])('不重复请求不可恢复或重试已耗尽的分段 %i', async (status) => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, { headers: { 'Content-Length': '4', ETag: '"v1"' } }),
      )
      .mockImplementation(
        async () =>
          new Response(null, {
            status,
            headers: status === 503 ? { 'X-Marchen-Retry-Exhausted': '1' } : {},
          }),
      )
    vi.stubGlobal('fetch', fetcher)
    try {
      const source = await openRangeSource('marchen://media/test')
      await expect(
        readRemoteSubtitleRange(
          (signal) => source.read(0, 4, signal),
          new AbortController().signal,
        ),
      ).rejects.toMatchObject({
        reason: 'read_failed',
        cause: { details: { httpStatus: status, retryable: false } },
      })
      expect(fetcher).toHaveBeenCalledTimes(2) // HEAD + 一次 GET
    } finally {
      vi.unstubAllGlobals()
    }
  })
  it('短暂断网后只重试失败的读取', async () => {
    vi.useFakeTimers()
    try {
      const read = vi
        .fn()
        .mockRejectedValueOnce(new TypeError('offline'))
        .mockResolvedValue(new Uint8Array([1]))
      const result = readRemoteSubtitleRange(read, new AbortController().signal)
      await vi.advanceTimersByTimeAsync(999)
      expect(read).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(await result).toEqual(new Uint8Array([1]))
      expect(read).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
  it('持续失败时限制重试次数，超出预算直接停止', async () => {
    vi.useFakeTimers()
    try {
      const read = vi.fn().mockRejectedValue(new TypeError('offline'))
      const signal = new AbortController().signal
      const result = expect(readRemoteSubtitleRange(read, signal)).rejects.toMatchObject({
        reason: 'read_failed',
      })
      await vi.advanceTimersByTimeAsync(12000)
      await result
      expect(read).toHaveBeenCalledTimes(4)
      const limit = vi.fn().mockRejectedValue(new SubtitleError('too_large', '预算不足'))
      await expect(readRemoteSubtitleRange(limit, signal)).rejects.toMatchObject({
        reason: 'too_large',
      })
      expect(limit).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
  it('取消立即结束等待，不再请求', async () => {
    const read = vi.fn().mockRejectedValue(new TypeError('offline'))
    const controller = new AbortController()
    const result = readRemoteSubtitleRange(read, controller.signal)
    await Promise.resolve()
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(read).toHaveBeenCalledTimes(1)
  })
})

it('桌面内嵌扫描失败仍列出同目录外挂，并释放读取租约', async () => {
  const release = vi.fn()
  const close = vi.fn()
  const failure = vi.fn()
  vi.mocked(openPlaybackResource).mockResolvedValueOnce({
    acquire: () => ({ source: { size: 8, read: async () => new Uint8Array(8) }, release }),
    close,
  } as unknown as Awaited<ReturnType<typeof openPlaybackResource>>)
  ipc.matchSubtitleFile.mockResolvedValueOnce([{ filePath: '/a.ass', fileName: 'a.ass' }])
  const tracks = await createElectronSubtitleCatalogPort().list(
    { kind: 'electron-file', hash: 'a', name: 'a.mkv', path: '/a.mkv', size: 8 },
    undefined,
    failure,
  )
  expect(tracks).toMatchObject([{ origin: 'external', title: 'a.ass' }])
  expect(failure).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reason: 'container_invalid' }))
  expect(release).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})
