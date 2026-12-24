import type { MediaEvent, MediaPort, PlaybackMediaSnapshot, PlaybackSource } from '../src/types'
import { Subject } from 'rxjs'
import { describe, expect, it, vi } from 'vitest'
import { PlaybackSession } from '../src/session'

const source = (id: string, autoplay = false): PlaybackSource => ({
  id,
  url: `media://${id}`,
  autoplay,
})

const snapshot = (overrides: Partial<PlaybackMediaSnapshot> = {}): PlaybackMediaSnapshot => ({
  currentTime: 0,
  duration: 120,
  volume: 1,
  muted: false,
  rate: 1,
  paused: true,
  seeking: false,
  ended: false,
  buffered: [],
  ...overrides,
})

const createMedia = () => {
  const events = new Subject<MediaEvent>()
  let currentSnapshot = snapshot()
  const media: MediaPort = {
    events$: events.asObservable(),
    setSource: vi.fn(),
    play: vi.fn().mockResolvedValue(undefined),
    pause: vi.fn(),
    seek: vi.fn(),
    setVolume: vi.fn(),
    setMuted: vi.fn(),
    setRate: vi.fn(),
    getSnapshot: vi.fn(() => currentSnapshot),
    destroy: vi.fn(),
  }

  return {
    events,
    media,
    setSnapshot(value: Partial<PlaybackMediaSnapshot>) {
      currentSnapshot = snapshot(value)
    },
  }
}

describe('playbackSession', () => {
  it('autoplay 的 play 先于 metadata 时仍保持 playing', () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('autoplay', true))
    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    events.next({
      type: 'metadata',
      sessionId: 1,
      snapshot: snapshot({ paused: false, duration: 120 }),
    })

    expect(session.currentState.status).toBe('playing')
  })

  it('映射基础命令并约束 seek 和音量', () => {
    const { media } = createMedia()
    const session = new PlaybackSession(media)

    session.load(source('one'))
    session.seek(999)
    session.setVolume(2)
    session.setMuted(true)
    session.setRate(1.5)
    session.pause()

    expect(media.setSource).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'one' }), 1)
    expect(media.seek).toHaveBeenCalledWith(120)
    expect(media.setVolume).toHaveBeenCalledWith(1)
    expect(media.setMuted).toHaveBeenCalledWith(true)
    expect(media.setRate).toHaveBeenCalledWith(1.5)
    expect(media.pause).toHaveBeenCalled()
  })

  it('autoplay 被拒绝时保持可交互暂停态', async () => {
    const { media } = createMedia()
    vi.mocked(media.play).mockRejectedValueOnce({ name: 'NotAllowedError' })
    const session = new PlaybackSession(media)

    session.load(source('autoplay', true))
    await session.play()

    expect(session.currentState.status).toBe('paused')
  })

  it('后台省电中断 autoplay 时标记待聚焦重试，用户主动暂停则清除', async () => {
    const { events, media } = createMedia()
    const backgroundError = Object.assign(
      new Error(
        'The play() request was interrupted because video-only background media was paused to save power.',
      ),
      { name: 'AbortError' },
    )
    vi.mocked(media.play).mockRejectedValueOnce(backgroundError).mockResolvedValue(undefined)
    const session = new PlaybackSession(media)
    session.load(source('background-autoplay', true))

    await session.play()
    expect(session.currentState.status).toBe('paused')
    expect(session.shouldRetryAutoplay).toBe(true)
    await session.play()
    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    expect(session.shouldRetryAutoplay).toBe(false)

    vi.mocked(media.play).mockRejectedValueOnce(backgroundError)
    await session.play()
    expect(session.shouldRetryAutoplay).toBe(true)
    session.pause()
    expect(session.shouldRetryAutoplay).toBe(false)
  })

  it('play 先成功、后异步 pause 的后台省电路径也可重试', async () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('async-background-pause', true))
    await session.play()
    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    events.next({
      type: 'pause',
      sessionId: 1,
      snapshot: snapshot({ paused: true, currentTime: 0 }),
    })
    expect(session.shouldRetryAutoplay).toBe(true)

    await session.play()
    events.next({
      type: 'time-update',
      sessionId: 1,
      snapshot: snapshot({ paused: false, currentTime: 1 }),
    })
    expect(session.shouldRetryAutoplay).toBe(false)

    session.pause()
    events.next({
      type: 'pause',
      sessionId: 1,
      snapshot: snapshot({ paused: true, currentTime: 0 }),
    })
    expect(session.shouldRetryAutoplay).toBe(false)
  })

  it('媒体错误进入结构化 error 状态', () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('broken'))

    events.next({
      type: 'error',
      sessionId: 1,
      error: {
        code: 'decode',
        message: '无法解码',
        recoverable: false,
      },
    })

    expect(session.currentState).toMatchObject({
      status: 'error',
      error: { code: 'decode' },
    })
  })

  it('play 的不支持错误被分类为不可恢复兼容错误', async () => {
    const { media } = createMedia()
    vi.mocked(media.play).mockRejectedValueOnce({
      name: 'NotSupportedError',
      message: 'codec is not supported',
    })
    const session = new PlaybackSession(media)
    session.load(source('unsupported'))

    await session.play()

    expect(session.currentState).toMatchObject({
      status: 'error',
      error: { code: 'not-supported', recoverable: false },
    })
  })

  it('从 playing seek 后恢复播放', async () => {
    const { events, media, setSnapshot } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('seek'))

    setSnapshot({ paused: false, currentTime: 10 })
    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    session.seek(40)
    expect(session.currentState).toMatchObject({
      status: 'seeking',
      targetTime: 40,
      resumeAfterSeek: true,
    })

    events.next({
      type: 'seeked',
      sessionId: 1,
      snapshot: snapshot({ currentTime: 40, paused: false }),
    })
    await Promise.resolve()

    expect(session.currentState.status).toBe('playing')
    expect(media.play).toHaveBeenCalled()
  })

  it('source 替换 seek 只锁定逻辑目标，不操作旧媒体', () => {
    const { media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('generation-seek'))

    session.beginSourceSeek(45)

    expect(session.currentState).toMatchObject({ status: 'seeking', targetTime: 45 })
    expect(media.seek).not.toHaveBeenCalled()
  })

  it('ended 公开完成状态', () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('ended'))

    events.next({
      type: 'ended',
      sessionId: 1,
      snapshot: snapshot({ currentTime: 120, ended: true }),
    })

    expect(session.currentState).toMatchObject({ status: 'ended', duration: 120 })
  })

  it('换源和取消后忽略旧 sessionId 的迟到事件', () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('first'))
    session.load(source('second'))

    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    expect(session.currentState).toMatchObject({ status: 'loading', source: { id: 'second' } })

    session.cancel()
    events.next({ type: 'play', sessionId: 2, snapshot: snapshot({ paused: false }) })
    expect(session.currentState.status).toBe('idle')
  })

  it('destroy 后释放 Port 且不再接收事件或命令', async () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('destroy'))
    session.destroy()

    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    await session.play()

    expect(session.currentState.status).toBe('idle')
    expect(media.setSource).toHaveBeenLastCalledWith(null, 2)
    expect(media.destroy).toHaveBeenCalledOnce()
    expect(media.play).not.toHaveBeenCalled()
  })

  it('只读时钟按需读取快照且不发布状态', () => {
    const { media, setSnapshot } = createMedia()
    const session = new PlaybackSession(media)
    const states = vi.fn()
    session.state$.subscribe(states)
    session.load(source('clock'))
    const emissionCount = states.mock.calls.length

    setSnapshot({ currentTime: 42, buffered: [[0, 30]] })
    expect(session.clock.now()).toBe(42)
    expect(session.clock.snapshot()).toMatchObject({ currentTime: 42, buffered: [[0, 30]] })
    expect(states).toHaveBeenCalledTimes(emissionCount)
  })

  it('连续 seek 保留播放意图，跳转中显式暂停取消恢复', () => {
    const { events, media } = createMedia()
    const session = new PlaybackSession(media)
    session.load(source('seeks'))
    events.next({ type: 'play', sessionId: 1, snapshot: snapshot({ paused: false }) })
    session.seek(10)
    session.seek(20)
    expect(session.currentState).toMatchObject({ status: 'seeking', resumeAfterSeek: true })
    session.pause()
    events.next({
      type: 'seeked',
      sessionId: 1,
      snapshot: snapshot({ currentTime: 20, paused: true }),
    })
    expect(session.currentState.status).toBe('paused')
    expect(media.play).not.toHaveBeenCalled()
  })

  it('原文件 startTime 是打开位置，不重复加成逻辑偏移', () => {
    const { media, setSnapshot } = createMedia()
    const session = new PlaybackSession(media)
    session.load({ id: 'compat', engine: 'compat', resourceId: 'file', startTime: 40 })
    setSnapshot({ currentTime: 40, duration: 120 })
    expect(session.clock.now()).toBe(40)
    session.seek(50)
    expect(media.seek).toHaveBeenCalledWith(50)
  })

  it('把 generation 局部时间映射为原视频逻辑时间', () => {
    const { events, media, setSnapshot } = createMedia()
    const session = new PlaybackSession(media)
    session.load({
      ...source('generation'),
      timeline: { originalDuration: 3_600, offset: 1_800, calibrated: true },
    })

    const local = snapshot({ currentTime: 5, duration: 100, buffered: [[0, 20]] })
    setSnapshot(local)
    events.next({ type: 'metadata', sessionId: 1, snapshot: local })
    expect(session.currentState).toMatchObject({
      status: 'ready',
      currentTime: 1_805,
      duration: 3_600,
    })
    expect(session.clock.now()).toBe(1_805)
    expect(session.clock.snapshot().buffered).toEqual([[1_800, 1_820]])

    session.seek(1_850)
    expect(session.currentState).toMatchObject({ targetTime: 1_850, duration: 3_600 })
    expect(media.seek).toHaveBeenCalledWith(50)

    events.next({ type: 'ended', sessionId: 1, snapshot: local })
    expect(session.currentState).toMatchObject({ status: 'ended', duration: 3_600 })
  })

  it('换 generation 后按逻辑时间恢复播放参数并在 seeked 后续播', async () => {
    const { events, media, setSnapshot } = createMedia()
    const session = new PlaybackSession(media)
    session.load({
      ...source('replacement'),
      timeline: { originalDuration: 3_600, offset: 1_800, calibrated: true },
    })
    setSnapshot({ duration: 100, currentTime: 0, paused: true })
    session.restore({ currentTime: 1_845, volume: 0.4, muted: true, rate: 1.5, paused: false })

    expect(media.setVolume).toHaveBeenCalledWith(0.4)
    expect(media.setMuted).toHaveBeenCalledWith(true)
    expect(media.setRate).toHaveBeenCalledWith(1.5)
    expect(media.seek).toHaveBeenCalledWith(45)
    expect(session.currentState).toMatchObject({
      status: 'seeking',
      targetTime: 1_845,
      resumeAfterSeek: true,
    })

    events.next({
      type: 'seeked',
      sessionId: 1,
      snapshot: snapshot({ duration: 100, currentTime: 45, paused: true }),
    })
    await Promise.resolve()
    expect(media.play).toHaveBeenCalledOnce()
    expect(session.currentState.status).toBe('playing')
  })
})

describe('原生进度条拖动', () => {
  const setup = (paused = false) => {
    const mock = createMedia()
    const session = new PlaybackSession(mock.media)
    session.load(source('video'))
    mock.setSnapshot({ currentTime: 12, paused })
    mock.events.next({ type: 'metadata', sessionId: 1, snapshot: mock.media.getSnapshot() })
    return { ...mock, session }
  }

  it('拖过片尾不向观察者提交中间位置，目标已就绪时不重复 seek', () => {
    const { session, media, events, setSnapshot } = setup()
    const states: string[] = []
    session.state$.subscribe((state) => states.push(state.status))
    const drag = session.beginNativeScrub()!
    expect(media.pause).toHaveBeenCalledTimes(1)
    drag.move(119)
    for (const type of [
      'pause',
      'seeking',
      'time-update',
      'seeked',
      'can-play',
      'ended',
    ] as const) {
      events.next({ type, sessionId: 1, snapshot: snapshot({ currentTime: 119 }) })
    }
    expect(session.currentState).toMatchObject({ status: 'paused', currentTime: 12 })
    expect(media.play).not.toHaveBeenCalled()
    drag.move(34)
    drag.move(34)
    setSnapshot({ currentTime: 34 })
    drag.finish(34)
    expect(media.seek).toHaveBeenCalledTimes(2)
    expect(media.play).toHaveBeenCalledTimes(1)
    expect(states).toEqual(['playing', 'paused', 'seeking', 'playing'])
  })

  it('定位期间仅保留最新目标，完成后立即提交，拖回当前目标撤销排队', () => {
    const { session, media, events, setSnapshot } = setup()
    const drag = session.beginNativeScrub()!
    drag.move(10)
    setSnapshot({ currentTime: 10, seeking: true })
    drag.move(20)
    drag.move(30)
    expect(media.seek).toHaveBeenCalledTimes(1)
    setSnapshot({ currentTime: 10 })
    events.next({ type: 'seeked', sessionId: 1, snapshot: media.getSnapshot() })
    expect(media.seek).toHaveBeenLastCalledWith(30)
    setSnapshot({ currentTime: 30, seeking: true })
    drag.move(50)
    drag.move(30)
    setSnapshot({ currentTime: 30 })
    events.next({ type: 'seeked', sessionId: 1, snapshot: media.getSnapshot() })
    expect(media.seek).toHaveBeenCalledTimes(2)
    expect(media.play).not.toHaveBeenCalled()
    drag.finish(30)
    expect(media.seek).toHaveBeenCalledTimes(2)
    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('快速松手直接定位到最终时间，不再执行排队中的位置', () => {
    const { session, media, events, setSnapshot } = setup()
    const drag = session.beginNativeScrub()!
    drag.move(10)
    setSnapshot({ currentTime: 10, seeking: true })
    drag.move(20)
    drag.finish(35)
    expect(media.seek).toHaveBeenCalledTimes(2)
    expect(media.seek).toHaveBeenLastCalledWith(35)
    events.next({
      type: 'seeked',
      sessionId: 1,
      snapshot: snapshot({ currentTime: 35, seeking: true }),
    })
    expect(media.play).not.toHaveBeenCalled()
    events.next({ type: 'seeked', sessionId: 1, snapshot: snapshot({ currentTime: 35 }) })
    expect(media.seek).toHaveBeenCalledTimes(2)
    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('松手仍在定位时沿用当前请求，在 seeked 后续播一次', () => {
    const { session, media, events, setSnapshot } = setup()
    const drag = session.beginNativeScrub()!
    drag.move(30)
    setSnapshot({ currentTime: 30, seeking: true })
    drag.finish(30)
    expect(session.currentState).toMatchObject({ status: 'seeking', resumeAfterSeek: true })
    expect(media.seek).toHaveBeenCalledTimes(1)
    expect(media.play).not.toHaveBeenCalled()
    events.next({ type: 'seeked', sessionId: 1, snapshot: snapshot({ currentTime: 30 }) })
    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('取消拖动恢复原位置，暂停状态不自动播放', () => {
    const { session, media, events, setSnapshot } = setup(true)
    const drag = session.beginNativeScrub()!
    drag.move(65)
    setSnapshot({ currentTime: 65, seeking: true })
    drag.move(85)
    drag.finish()
    expect(media.seek).toHaveBeenLastCalledWith(12)
    events.next({ type: 'seeked', sessionId: 1, snapshot: snapshot({ currentTime: 12 }) })
    expect(media.play).not.toHaveBeenCalled()
    expect(session.currentState.status).toBe('paused')
  })

  it('按逻辑偏移定位，换源后丢弃旧手势，兼容内核不接管拖动', () => {
    const { session, media, events } = setup()
    session.load({
      ...source('offset'),
      timeline: { offset: 20, originalDuration: 140, calibrated: true },
    })
    events.next({ type: 'metadata', sessionId: 2, snapshot: media.getSnapshot() })
    const drag = session.beginNativeScrub()!
    drag.move(35)
    expect(media.seek).toHaveBeenLastCalledWith(15)
    session.load({ id: 'compat', engine: 'compat', resourceId: 'test' })
    events.next({ type: 'metadata', sessionId: 3, snapshot: snapshot() })
    drag.move(55)
    expect(drag.finish(60)).toBe(false)
    expect(session.beginNativeScrub()).toBeUndefined()
    expect(media.seek).toHaveBeenCalledTimes(1)
  })
})
