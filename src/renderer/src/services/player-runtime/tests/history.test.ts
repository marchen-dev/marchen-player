import type { Player, PlayerSnapshot } from '@marchen-dev/player'
import type { DB_History } from '@renderer/database/schemas/history'
import type { PlaybackMediaSnapshot } from '@renderer/features/player/session/types'
import { PlayerRuntime } from '@renderer/features/player/session/runtime'
import { resumeTime } from '@renderer/services/history/progress'
import { describe, expect, it, vi } from 'vitest'
import { PlaybackHistoryAdapter } from '../history/playback-history-adapter'
import {
  invalidateThumbnailWrites,
  PlaybackSnapshotAdapter,
} from '../history/playback-snapshot-adapter'
import {
  resolvePlaylistNeighbors,
  samePlaylistSource,
  subscribeAutomaticNext,
} from '../history/playlist'
import { usableThumbnail } from '../platform/video-snapshot'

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

interface MediaEvent {
  type: 'play' | 'pause' | 'metadata' | 'seeking' | 'seeked' | 'ended' | 'time-update'
}
const createRuntime = () => {
  const listeners = new Set<() => void>()
  let current = {
    ...mediaSnapshot(),
    engine: 'native',
    status: 'opening',
    canPlay: true,
    playbackRate: 1,
  } as unknown as PlayerSnapshot
  const media = {
    getSnapshot: () => current,
    getCurrentTime: () => current.currentTime,
    getVideoElement: () => null,
    seek: vi.fn(async (_time: number) => {}),
    on: () => () => {},
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  const runtime = new PlayerRuntime(media as unknown as Player, 'video', 'test')
  return {
    runtime,
    media,
    emit: (type: MediaEvent['type'], value: PlaybackMediaSnapshot) => {
      const status =
        type === 'metadata'
          ? 'ready'
          : type === 'seeking' || type === 'ended'
            ? type
            : value.paused
              ? 'paused'
              : 'playing'
      current = { ...current, ...value, playbackRate: value.rate, status }
      listeners.forEach((listener) => listener())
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
    const repository = { update: vi.fn(async () => 1) }
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository,
      markStarted,
    })
    adapter.start()
    adapter.setMatch('hash', 1, 2)
    expect(markStarted).not.toHaveBeenCalled()

    emit('metadata', mediaSnapshot({ duration: 120 }))
    await vi.waitFor(() => expect(markStarted).toHaveBeenCalledWith(1, 2, 'hash'))
    emit('play', mediaSnapshot({ duration: 120, paused: false }))
    expect(markStarted).toHaveBeenCalledOnce()
    adapter.dispose()
  })

  it('优先播放后暂停，后台匹配到达才补写一次，忽略旧视频和销毁后的结果', () => {
    const { runtime, emit } = createRuntime()
    const markStarted = vi.fn(async () => {})
    const options = {
      runtime,
      hash: 'hash',
      repository: { update: vi.fn(async () => 1) },
      markStarted,
    }
    const adapter = new PlaybackHistoryAdapter(options)
    adapter.start()
    adapter.setMatch('hash', 0, 0)
    emit('play', mediaSnapshot())
    emit('pause', mediaSnapshot({ paused: true, currentTime: 5 }))
    adapter.setMatch('previous', 1, 1)
    expect(markStarted).not.toHaveBeenCalled()
    adapter.setMatch('hash', 1, 2)
    adapter.setMatch('hash', 1, 2)
    emit('play', mediaSnapshot())
    expect(markStarted).toHaveBeenCalledWith(1, 2, 'hash')
    adapter.dispose()
    const next = new PlaybackHistoryAdapter(options)
    next.start()
    next.dispose()
    next.setMatch('hash', 1, 3)
    expect(markStarted).toHaveBeenCalledOnce()
  })

  it('重新匹配成功时观看标记跟随新剧集，相同匹配的重复通知不刷新观看时间', () => {
    const { runtime, emit } = createRuntime()
    const markStarted = vi.fn(async () => {})
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { update: vi.fn(async () => 1) },
      markStarted,
    })
    adapter.start()
    emit('play', mediaSnapshot())
    adapter.setMatch('hash', 1, 1)
    adapter.setMatch('hash', 1, 1)
    adapter.setMatch('hash', 1, 2)
    adapter.setMatch('hash', 2, 3)
    adapter.setMatch('hash', 2, 3)
    expect(markStarted.mock.calls).toEqual([
      [1, 1, 'hash'],
      [1, 2, 'hash'],
      [2, 3, 'hash'],
    ])
    adapter.dispose()
  })

  it('约 2 秒节流保存', async () => {
    const { runtime, media, emit } = createRuntime()
    const update = vi.fn(async () => 1)
    let now = 0
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { update },
      now: () => now,
    })

    adapter.start()
    expect(media.seek).not.toHaveBeenCalled()
    emit('seeked', mediaSnapshot({ currentTime: 40, paused: true }))
    emit('time-update', mediaSnapshot({ currentTime: 41 }))
    emit('time-update', mediaSnapshot({ currentTime: 42 }))
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    now = 2100
    emit('time-update', mediaSnapshot({ currentTime: 43 }))
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(2))
    adapter.dispose()
  })

  it('连续跳转期间退出只保存最近确认的位置，暂停定位成功后立即写入', async () => {
    const { runtime, emit } = createRuntime()
    const update = vi.fn(async () => 1)
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { update },
      now: () => 0,
    })
    adapter.start()
    emit('seeking', mediaSnapshot({ currentTime: 60 }))
    await adapter.flush()
    expect(update).not.toHaveBeenCalled()
    emit('time-update', mediaSnapshot({ currentTime: 12 }))
    emit('time-update', mediaSnapshot({ currentTime: 13 }))
    emit('seeking', mediaSnapshot({ currentTime: 82 }))
    emit('seeking', mediaSnapshot({ currentTime: 91 }))
    await adapter.flush()
    expect(update).toHaveBeenLastCalledWith('hash', expect.objectContaining({ progress: 13 }))
    emit('seeked', mediaSnapshot({ currentTime: 90.96, paused: true }))
    await vi.waitFor(() =>
      expect(update).toHaveBeenLastCalledWith('hash', expect.objectContaining({ progress: 90.96 })),
    )
    emit('seeking', mediaSnapshot({ currentTime: 66 }))
    adapter.dispose()
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(4))
    expect(update).toHaveBeenLastCalledWith('hash', expect.objectContaining({ progress: 90.96 }))
  })

  it('只有到达片尾才从头播放', () => {
    expect(resumeTime(historyRecord({ progress: 90 }))).toBe(90)
    expect(resumeTime(historyRecord({ progress: 99.98 }))).toBe(99.98)
    expect(resumeTime(historyRecord({ progress: 100 }))).toBe(0)
    expect(resumeTime(historyRecord({ progress: 101 }))).toBe(0)
    expect(resumeTime(undefined)).toBe(0)
  })

  it('初始零秒快照不能覆盖续播位置', async () => {
    const { runtime, emit } = createRuntime()
    const update = vi.fn(async () => 1)
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { update },
    })
    adapter.start()
    emit('metadata', mediaSnapshot({ currentTime: 0 }))
    await adapter.flush()
    adapter.dispose()
    expect(update).not.toHaveBeenCalled()
  })

  it('ended 将进度收口到 duration', async () => {
    const { runtime, emit } = createRuntime()
    const update = vi.fn(async () => 1)
    const adapter = new PlaybackHistoryAdapter({
      runtime,
      hash: 'hash',
      repository: { update },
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
  function setup() {
    const { runtime, emit } = createRuntime()
    let now = 0
    const video = {} as HTMLVideoElement
    const capture = vi.fn<() => Promise<string | undefined>>().mockResolvedValue('frame')
    const update = vi.fn(async () => 1)
    const onError = vi.fn()
    const adapter = new PlaybackSnapshotAdapter({
      runtime,
      hash: 'hash',
      logicalId: 'video',
      video,
      snapshot: { capture },
      repository: { update },
      onError,
      now: () => now,
    })
    adapter.start()
    emit('metadata', mediaSnapshot({ paused: true }))
    emit('play', mediaSnapshot())
    const tick = async (
      seconds: number,
      currentTime: number,
      type: MediaEvent['type'] = 'time-update',
      duration = 100,
    ) => {
      now += seconds * 1000
      emit(
        type,
        mediaSnapshot({
          duration,
          currentTime,
          paused: type === 'pause',
          seeking: type === 'seeking',
        }),
      )
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
    return { adapter, capture, update, onError, tick, runtime, video }
  }

  it('不跳到中点，播放三秒首截，持续播放一分钟后更新，播完不覆盖', async () => {
    const { adapter, capture, update, tick, video } = setup()
    await tick(2, 2)
    expect(capture).not.toHaveBeenCalled()
    await tick(1, 3)
    expect(capture).toHaveBeenCalledWith({ video })
    expect(update).toHaveBeenCalledWith('hash', { thumbnail: 'frame' })
    await tick(59, 62)
    expect(update).toHaveBeenCalledOnce()
    await tick(1, 63)
    await tick(37, 100, 'ended')
    adapter.dispose()
    expect(update).toHaveBeenCalledTimes(2)
  })
  it('暂停保存，跳转后等待稳定播放且遵守十秒间隔', async () => {
    const { tick, update, adapter } = setup()
    await tick(3, 3)
    await tick(2, 5, 'pause')
    expect(update).toHaveBeenCalledOnce()
    await tick(1, 40, 'seeking')
    await tick(0, 40, 'seeked')
    await tick(2, 42)
    expect(update).toHaveBeenCalledOnce()
    await tick(5, 47)
    await tick(12, 59, 'pause')
    expect(update).toHaveBeenCalledTimes(3)
    await tick(0, 70, 'seeking')
    await tick(15, 70, 'seeked')
    await tick(1, 71)
    expect(update).toHaveBeenCalledTimes(3)
    await tick(1, 72)
    expect(update).toHaveBeenCalledTimes(4)
    adapter.dispose()
  })
  it('坏帧和截图失败不覆盖旧图，播放中重试', async () => {
    const { capture, onError, update, tick, adapter } = setup()
    capture.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('decode'))
    await tick(3, 3)
    await tick(10, 13)
    expect(update).not.toHaveBeenCalled()
    expect(onError).toHaveBeenCalledOnce()
    await tick(10, 23)
    expect(update).toHaveBeenCalledOnce()
    adapter.dispose()
  })
  it('退出前取当前画面，清理缩略图后丢弃晚到的编码结果', async () => {
    const { tick, adapter, capture, update } = setup()
    await tick(1, 1)
    adapter.dispose()
    expect(capture).toHaveBeenCalledOnce()
    invalidateThumbnailWrites()
    await tick(60, 61)
    expect(update).not.toHaveBeenCalled()
  })
  it('切换来源后不把新画面写进旧记录', async () => {
    const { tick, adapter, runtime, capture } = setup()
    await tick(1, 1)
    vi.spyOn(runtime, 'state', 'get').mockReturnValue({
      status: 'loading',
      source: { id: 'next', url: 'new' },
    })
    adapter.dispose()
    expect(capture).not.toHaveBeenCalled()
  })
  it('短片在播完前提前首截', async () => {
    const { tick, update, adapter } = setup()
    await tick(0.75, 0.75, 'time-update', 2)
    expect(update).toHaveBeenCalledOnce()
    adapter.dispose()
  })

  it('短时间播放后切集，可以保留已复制的最后画面', async () => {
    const { tick, update, adapter } = setup()
    await tick(1, 1)
    adapter.dispose()
    await vi.waitFor(() => expect(update).toHaveBeenCalledWith('hash', { thumbnail: 'frame' }))
  })

  it('跳过黑帧和纯色帧', () => {
    expect(usableThumbnail(new Uint8ClampedArray(100))).toBe(false)
    expect(usableThumbnail(new Uint8ClampedArray(100).fill(220))).toBe(false)
    expect(usableThumbnail(new Uint8ClampedArray([0, 0, 0, 255, 180, 165, 130, 255]))).toBe(true)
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
    const transition = vi.fn()
    let available: typeof next | undefined
    const unsubscribe = subscribeAutomaticNext(
      runtime,
      { list: vi.fn(), play },
      async () => available,
      transition,
    )

    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    expect(transition).not.toHaveBeenCalled()
    await flush()
    expect(transition).toHaveBeenCalledExactlyOnceWith('finished')
    expect(play).not.toHaveBeenCalled()

    emit('play', mediaSnapshot({ currentTime: 0, paused: false }))
    expect(transition).toHaveBeenLastCalledWith('playing')
    available = next
    emit('ended', mediaSnapshot({ currentTime: 100, ended: true }))
    await flush()
    expect(transition).toHaveBeenLastCalledWith('advancing')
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
    repository: { update: vi.fn(async () => 1) },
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
      update: vi.fn(async () => {
        throw new Error('磁盘写入失败')
      }),
    },
    onError: vi.fn(),
  })
  emit('metadata', mediaSnapshot({ duration: 100, currentTime: 21 }))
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
