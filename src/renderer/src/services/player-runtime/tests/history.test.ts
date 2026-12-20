import type { MediaEvent, MediaPort, PlaybackMediaSnapshot } from '@marchen/playback-core'
import type { DB_History } from '@renderer/database/schemas/history'
import { Subject } from 'rxjs'
import { describe, expect, it, vi } from 'vitest'
import { PlaybackHistoryAdapter } from '../history/playback-history-adapter'
import { PlaybackSnapshotAdapter } from '../history/playback-snapshot-adapter'
import {
  resolvePlaylistNeighbors,
  samePlaylistSource,
  subscribeAutomaticNext,
} from '../history/playlist'
import { subscribeVideoLoop } from '../history/video-loop'
import { PlayerRuntime } from '../runtime'

const mediaSnapshot = (overrides: Partial<PlaybackMediaSnapshot> = {}): PlaybackMediaSnapshot => ({
  currentTime: 0,
  duration: 100,
  volume: 1,
  muted: false,
  rate: 1,
  paused: false,
  seeking: false,
  ended: false,
  buffered: [],
  ...overrides,
})

const createRuntime = () => {
  const events = new Subject<MediaEvent>()
  let current = mediaSnapshot()
  const media: MediaPort = {
    events$: events,
    setSource: vi.fn(),
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    setMuted: vi.fn(),
    setRate: vi.fn(),
    getSnapshot: () => current,
    destroy: vi.fn(),
  }
  const runtime = new PlayerRuntime(media)
  runtime.load({ id: 'video', url: 'marchen:///video.mkv' })
  return {
    runtime,
    media,
    emit: (type: MediaEvent['type'], value: PlaybackMediaSnapshot) => {
      current = value
      events.next({ type, sessionId: 1, snapshot: value } as MediaEvent)
    },
  }
}

const historyRecord = (changes: Partial<DB_History> = {}): DB_History => ({
  hash: 'hash',
  source: { kind: 'electron-file' as const, path: '/video.mkv', name: 'video.mkv', size: 1 },
  progress: 0,
  duration: 100,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...changes,
})

describe('playbackHistoryAdapter', () => {
  it('只有媒体 ready 后才更新最近观看，加载失败不会污染', async () => {
    const { runtime, emit } = createRuntime()
    const markStarted = vi.fn(async () => {})
    const repository = {
      get: vi.fn(async () => ({
        hash: 'hash',
        source: { kind: 'electron-file' as const, path: '/video.mkv', name: 'video.mkv', size: 1 },
        animeId: 1,
        episodeId: 2,
        progress: 0,
        duration: 0,
        updatedAt: '',
      })),
      update: vi.fn(async () => 1),
    }
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository,
      markStarted,
      markWatched: vi.fn(async () => {}),
    })
    adapter.start()
    await vi.waitFor(() => expect(repository.get).toHaveBeenCalled())
    expect(markStarted).not.toHaveBeenCalled()

    emit('metadata', mediaSnapshot({ duration: 120 }))
    await vi.waitFor(() => expect(markStarted).toHaveBeenCalledWith(1, 2, 'hash'))
    emit('play', mediaSnapshot({ duration: 120, paused: false }))
    expect(markStarted).toHaveBeenCalledOnce()
    adapter.dispose()
  })

  it('恢复未完成进度，并约 2 秒节流保存', async () => {
    const { runtime, media, emit } = createRuntime()
    const update = vi.fn(async () => 1)
    let now = 0
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { get: vi.fn(async () => historyRecord({ progress: 40 })), update },
      markWatched: vi.fn(),
      now: () => now,
    })

    adapter.start()
    await vi.waitFor(() => expect(media.seek).toHaveBeenCalledWith(40))
    emit('seeked', mediaSnapshot({ currentTime: 40, paused: true }))
    emit('time-update', mediaSnapshot({ currentTime: 41 }))
    emit('time-update', mediaSnapshot({ currentTime: 42 }))
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    now = 2100
    emit('time-update', mediaSnapshot({ currentTime: 43 }))
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    adapter.dispose()
  })

  it('完成度达到 90% 时不恢复进度并只标记一次已看', async () => {
    const { runtime, media, emit } = createRuntime()
    const markWatched = vi.fn(async () => {})
    const record = historyRecord({ progress: 90, animeId: 1, episodeId: 2 })
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { get: vi.fn(async () => record), update: vi.fn(async () => 1) },
      markWatched,
    })

    adapter.start()
    await Promise.resolve()
    expect(media.seek).not.toHaveBeenCalled()
    emit('time-update', mediaSnapshot({ currentTime: 91 }))
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await vi.waitFor(() => expect(markWatched).toHaveBeenCalledTimes(1))
    adapter.dispose()
  })

  it('ended 将进度收口到 duration', async () => {
    const { runtime, emit } = createRuntime()
    const update = vi.fn(async () => 1)
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { get: vi.fn(async () => historyRecord()), update },
      markWatched: vi.fn(),
    })

    adapter.start()
    await Promise.resolve()
    emit('ended', mediaSnapshot({ currentTime: 99, duration: 100, ended: true }))
    await vi.waitFor(() =>
      expect(update).toHaveBeenCalledWith('hash', expect.objectContaining({ progress: 100 })),
    )
    adapter.dispose()
  })
})

describe('playbackSnapshotAdapter', () => {
  it('metadata 截图失败不影响播放，退出取消后台任务而不另起读取', async () => {
    const { runtime, emit } = createRuntime()
    const capture = vi
      .fn()
      .mockRejectedValueOnce(new Error('decoder unavailable'))
      .mockResolvedValueOnce('data:image/jpeg;base64,ok')
    const update = vi.fn(async () => 1)
    const onError = vi.fn()
    const source = {
      kind: 'electron-file' as const,
      path: '/video.mkv',
      hash: 'hash',
      name: 'video.mkv',
      size: 1,
    }
    const adapter = new PlaybackSnapshotAdapter({
      runtime,
      hash: 'hash',
      source,
      snapshot: { capture },
      repository: { get: vi.fn(async () => undefined), update },
      onError,
    })

    adapter.start()
    emit('metadata', mediaSnapshot({ duration: 120 }))
    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce())
    emit('time-update', mediaSnapshot({ currentTime: 32, duration: 120 }))
    adapter.dispose()
    expect(update).not.toHaveBeenCalled()
    expect(capture).toHaveBeenCalledOnce()
    expect(capture).toHaveBeenCalledWith(expect.objectContaining({ source, time: 60 }))
    expect(capture.mock.calls[0][0].signal.aborted).toBe(true)
    expect(runtime.state.status).not.toBe('error')
  })
})

describe('自动下一集', () => {
  const next = { id: 'next', name: '下一集', path: '/next.mkv' }
  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

  it('仅在首次进入 ended 时解析并经 PlaylistPort 切换', async () => {
    const { runtime, emit } = createRuntime()
    const play = vi.fn()
    const resolveNext = vi.fn(async () => next)
    const unsubscribe = subscribeAutomaticNext(runtime, { list: vi.fn(), play }, resolveNext)

    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await flush()

    expect(resolveNext).toHaveBeenCalledOnce()
    expect(play).toHaveBeenCalledExactlyOnceWith(next)
    unsubscribe()
  })

  it('结束时才出现的新集也能续播，没有下一集则停留', async () => {
    const { runtime, emit } = createRuntime()
    const play = vi.fn()
    // 订阅时列表里还没有下一集，模拟追更：结束时重新扫描才拿到新下载的剧集
    let available: typeof next | undefined
    const unsubscribe = subscribeAutomaticNext(
      runtime,
      { list: vi.fn(), play },
      async () => available,
    )

    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await flush()
    expect(play).not.toHaveBeenCalled()

    emit('play', mediaSnapshot({ currentTime: 0, paused: false }))
    available = next
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await flush()
    expect(play).toHaveBeenCalledExactlyOnceWith(next)
    unsubscribe()
  })

  it('解析期间离开 ended 或已取消订阅时不切集', async () => {
    const { runtime, emit } = createRuntime()
    const play = vi.fn()
    let resolve!: (entry: typeof next) => void
    const resolveNext = () => new Promise<typeof next>((done) => (resolve = done))
    const unsubscribe = subscribeAutomaticNext(runtime, { list: vi.fn(), play }, resolveNext)

    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    emit('play', mediaSnapshot({ currentTime: 0, paused: false }))
    resolve(next)
    await flush()
    expect(play).not.toHaveBeenCalled()

    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    unsubscribe()
    resolve(next)
    await flush()
    expect(play).not.toHaveBeenCalled()
  })
})

it('协调器接管初始位置后，历史观察者不重复 seek', async () => {
  const { runtime, media } = createRuntime()
  const adapter = new PlaybackHistoryAdapter({
    runtime,
    hash: 'hash',
    restoreProgress: false,
    repository: { get: async () => historyRecord({ progress: 40 }), update: vi.fn(async () => 1) },
    markWatched: vi.fn(),
  })
  adapter.start()
  runtime.commands.seek(70)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(media.seek).toHaveBeenCalledExactlyOnceWith(70)
  adapter.dispose()
  runtime.destroy()
})

it('更新前 flush 必须传播写入失败，不能把日志降级当作保存成功', async () => {
  const { runtime, emit } = createRuntime()
  const adapter = new PlaybackHistoryAdapter({
    runtime,
    hash: 'hash',
    repository: {
      get: vi.fn(async () => historyRecord({})),
      update: vi.fn(async () => {
        throw new Error('磁盘写入失败')
      }),
    },
    markWatched: vi.fn(),
    onError: vi.fn(),
  })
  emit('metadata', mediaSnapshot({ duration: 100 }))
  await expect(adapter.flush()).rejects.toThrow('磁盘写入失败')
})

describe('媒体源播放列表', () => {
  const source = (itemRef: string) => ({
    kind: 'provider-item' as const,
    hash: `provider:s:${itemRef}`,
    sourceId: 's',
    provider: 'jellyfin' as const,
    itemRef,
    name: `${itemRef}.mkv`,
    size: 1,
  })
  const entry = (itemRef: string, sourceId = 's') => ({
    id: `${sourceId}:${itemRef}`,
    name: itemRef,
    provider: { sourceId, itemRef },
  })
  const playlist = [entry('ep1'), entry('ep2'), entry('ep3')]

  it('按来源与条目定位当前集及前后集', () => {
    expect(resolvePlaylistNeighbors(playlist, source('ep2'))).toEqual({
      currentIndex: 1,
      previous: playlist[0],
      next: playlist[2],
    })
    expect(samePlaylistSource(entry('ep2', 'other'), source('ep2'))).toBe(false)
  })

  it('最后一集没有下一集，播完停留', async () => {
    const { runtime, emit } = createRuntime()
    const play = vi.fn()
    const unsubscribe = subscribeAutomaticNext(
      runtime,
      { list: vi.fn(), play },
      async () => resolvePlaylistNeighbors(playlist, source('ep3')).next,
    )
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(play).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('播完自动切到同季下一集', async () => {
    const { runtime, emit } = createRuntime()
    const play = vi.fn()
    const unsubscribe = subscribeAutomaticNext(
      runtime,
      { list: vi.fn(), play },
      async () => resolvePlaylistNeighbors(playlist, source('ep1')).next,
    )
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(play).toHaveBeenCalledExactlyOnceWith(playlist[1])
    unsubscribe()
  })
})

describe('单视频循环', () => {
  it('播到结尾从头重播，且同一段结束只重播一次', async () => {
    const { runtime, media, emit } = createRuntime()
    const unsubscribe = subscribeVideoLoop(runtime)
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(media.seek).toHaveBeenCalledTimes(1)
    expect(media.seek).toHaveBeenCalledWith(0)
    // ended 状态的重复通知不再重播
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(media.seek).toHaveBeenCalledTimes(1)
    unsubscribe()
  })

  it('重新开始播放并再次结束后继续循环', async () => {
    const { runtime, media, emit } = createRuntime()
    const unsubscribe = subscribeVideoLoop(runtime)
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    emit('play', mediaSnapshot({ currentTime: 0, ended: false }))
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(media.seek).toHaveBeenCalledTimes(2)
    unsubscribe()
  })

  it('没有订阅时不会自动重播', async () => {
    const { media, emit } = createRuntime()
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(media.seek).not.toHaveBeenCalled()
  })
})
