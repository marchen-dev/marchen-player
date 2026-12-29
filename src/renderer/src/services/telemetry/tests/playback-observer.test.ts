import type { PlaybackState } from '@renderer/features/player/session/types'
import type { TelemetryEventMap, TelemetryEventName } from '../contracts'

import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlaybackTelemetryObserver } from '../playback-observer'
import {
  beginPlaybackTelemetrySession,
  configurePlaybackSessionContext,
  endPlaybackTelemetrySession,
  getPlaybackHeartbeat,
} from '../playback-session'

const seeking = (targetTime: number, requestId = 1) => ({
  sessionId: 1,
  requestId,
  targetTime,
  reason: 'seek' as const,
})
const source = { id: 'source', url: 'private', autoplay: true }
const playing = (time = 0): PlaybackState => ({
  status: 'playing',
  source,
  duration: 120,
  currentTime: time,
  rate: 1,
})
const presentation = {
  engine: 'compat' as const,
  backend: 'hevc-wasm' as const,
  firstFrame: true,
  buffering: false,
  width: 1920,
  height: 1080,
}

const harness = () => {
  let now = 1_000
  let id = 0
  const events: Array<{ name: TelemetryEventName; properties: object }> = []
  const observer = new PlaybackTelemetryObserver(
    'operation',
    {
      capture: <E extends TelemetryEventName>(name: E, properties: TelemetryEventMap[E]) =>
        void events.push({ name, properties }),
      breadcrumb: vi.fn(),
      startSpan: (_span, run) => void run(),
    },
    () => now,
    () => `attempt-${++id}`,
    'playback-session',
  )
  return { observer, events, tick: (ms: number) => void (now += ms) }
}

afterEach(() => configurePlaybackSessionContext())

describe('playback telemetry observer', () => {
  it('心跳读取当前播放和跳转信息，换片后旧会话结束不清空新会话', () => {
    const first = new PlaybackTelemetryObserver('first')
    const next = new PlaybackTelemetryObserver('next')
    first.finish('source_changed')
    const attempt = next.beginPrepare(1, 'compat')
    next.completeEnginePrepare(attempt, presentation, 'native-incompatible')
    next.observe({
      status: 'seeking',
      source,
      duration: 120,
      rate: 1,
      targetTime: 40,
      resumeAfterSeek: true,
    })
    next.onSeeking(seeking(40))
    next.observe(playing(41))
    next.onSeekEnd({ ...seeking(40), outcome: 'completed', currentTime: 41, durationMs: 11 })
    expect(getPlaybackHeartbeat()).toMatchObject({
      operation_id: 'next',
      playback_session_id: next.playbackSessionId,
      status: 'playing',
      engine: 'compat',
      backend: 'hevc-wasm',
      current_time: 41,
      last_seek_target: 40,
    })
    next.finish('source_changed')
    expect(getPlaybackHeartbeat()).toBeUndefined()
  })

  it('tracks prepare, first frame and final quality once', () => {
    const { observer, events, tick } = harness()
    const attempt = observer.beginPrepare(1)
    tick(50)
    tick(150)
    observer.completeEnginePrepare(attempt, presentation, 'native-incompatible')
    observer.observe(playing())
    observer.observe(playing(1))
    tick(2_000)
    observer.onWaiting()
    tick(1_500)
    observer.onPlaying()
    observer.observe(playing(3.5))
    tick(1_000)
    observer.observe({ status: 'ended', source, duration: 120, rate: 1 })
    observer.observe({ status: 'ended', source, duration: 120, rate: 1 })

    expect(events.filter((event) => event.name === 'playback_started')).toEqual([
      expect.objectContaining({
        properties: expect.objectContaining({ attempt_id: attempt, time_to_first_frame_ms: 200 }),
      }),
    ])
    expect(events.filter((event) => event.name === 'playback_stalled')).toEqual([
      expect.objectContaining({
        properties: expect.objectContaining({ stall_duration_ms: 1_500, recovered: true }),
      }),
    ])
    expect(events.at(-1)).toEqual({
      name: 'playback_ended',
      properties: {
        operation_id: 'operation',
        reason: 'ended',
        watched_ms: 3_000,
        stall_count: 1,
        stall_duration_ms: 1_500,
      },
    })
  })

  it('creates a new fallback attempt and ignores a late prepare completion', () => {
    const { observer, events } = harness()
    const directAttempt = observer.beginPrepare(1)
    const fallbackAttempt = observer.beginPrepare(2)
    expect(observer.completeEnginePrepare(directAttempt, presentation, 'native-trial')).toBe(false)
    expect(
      observer.completeEnginePrepare(fallbackAttempt, presentation, 'native-decode-failed'),
    ).toBe(true)
    expect(events.find((event) => event.name === 'media_prepare_completed')).toMatchObject({
      properties: {
        attempt_id: fallbackAttempt,
        engine: 'compat',
        backend: 'hevc-wasm',
        reason: 'native-decode-failed',
      },
    })
    expect(JSON.stringify(events)).not.toContain('private')
  })

  it('keeps playback session context generation-safe', () => {
    const setContext = vi.fn()
    configurePlaybackSessionContext(setContext)
    const first = beginPlaybackTelemetrySession()
    const second = beginPlaybackTelemetrySession()
    endPlaybackTelemetrySession(first)
    endPlaybackTelemetrySession(second)

    expect(setContext).toHaveBeenNthCalledWith(1, first)
    expect(setContext).toHaveBeenNthCalledWith(2, second)
    expect(setContext).toHaveBeenLastCalledWith(undefined)
  })
})

describe('seek 回执与首帧去重', () => {
  it('跳转记录发起时的来源、距离和缓冲范围，结束位置不覆盖起点', () => {
    const { observer, events } = harness()
    observer.beginPrepare(1, 'native')
    observer.observe(playing(40))
    for (const targetTime of [10, 20]) {
      observer.observe({
        status: 'seeking',
        source,
        duration: 120,
        targetTime,
        resumeAfterSeek: true,
        rate: 1,
      })
      observer.onSeeking(seeking(targetTime), 'webdav', [[10, 20]])
      observer.observe(playing(targetTime))
      observer.onSeekEnd({
        ...seeking(targetTime),
        outcome: 'completed',
        currentTime: targetTime,
        durationMs: 100,
      })
    }
    expect(
      events.filter((e) => e.name === 'playback_seek_completed').map((e) => e.properties),
    ).toMatchObject([
      { source_type: 'webdav', seek_distance_s: 30, target_buffered: true },
      { source_type: 'webdav', seek_distance_s: 10, target_buffered: false },
    ])
  })
  it('连续跳转分别记录旧目标取消和最新目标完成，不重复上报', () => {
    const { observer, events, tick } = harness()
    observer.beginPrepare(1, 'compat')
    const seek = (targetTime: number): PlaybackState => ({
      status: 'seeking',
      source,
      duration: 120,
      targetTime,
      resumeAfterSeek: true,
      rate: 1,
    })
    observer.observe(seek(50))
    observer.onSeeking(seeking(50))
    tick(20)
    observer.observe(seek(10))
    observer.onSeekEnd({ ...seeking(50), outcome: 'cancelled', durationMs: 20 })
    observer.onSeeking(seeking(10, 2))
    tick(70)
    observer.observe(playing(10))
    observer.onSeekEnd({ ...seeking(10, 2), outcome: 'completed', durationMs: 70, currentTime: 10 })
    observer.observe(playing(10.1))
    const results = events.filter((event) => event.name === 'playback_seek_completed')
    expect(results.map((event) => event.properties)).toEqual([
      expect.objectContaining({ target_time: 50, duration_ms: 20, result: 'cancelled' }),
      expect.objectContaining({ target_time: 10, duration_ms: 70, result: 'success' }),
    ])
  })
  it('忽略音轨重定位和旧回执，回退换核后使用 SDK 的终态和耗时', () => {
    const { observer, events } = harness()
    observer.beginPrepare(1, 'native')
    observer.onSeeking({ ...seeking(5), reason: 'audio-switch' })
    observer.onSeekEnd({
      ...seeking(5),
      reason: 'audio-switch',
      outcome: 'completed',
      durationMs: 10,
      currentTime: 5,
    })
    observer.onSeeking(seeking(20, 2))
    observer.beginPrepare(2, 'compat')
    observer.onSeekEnd({ ...seeking(20, 2), sessionId: 0, outcome: 'cancelled', durationMs: 10 })
    observer.onSeekEnd({ ...seeking(20), outcome: 'cancelled', durationMs: 20 })
    observer.onSeekEnd({
      ...seeking(20, 2),
      outcome: 'completed',
      durationMs: 123,
      currentTime: 20,
    })
    expect(
      events.filter((e) => e.name === 'playback_seek_completed').map((e) => e.properties),
    ).toMatchObject([{ target_time: 20, result: 'success', duration_ms: 123 }])
  })
  it('同一 attempt 的重复首帧与换内核取消都只记录一次', () => {
    const { observer, events } = harness()
    const attempt = observer.beginPrepare(1, 'native')
    expect(observer.completeEnginePrepare(attempt, presentation, 'trial')).toBe(true)
    expect(observer.completeEnginePrepare(attempt, presentation, 'trial')).toBe(false)
    observer.observe({
      status: 'seeking',
      source,
      duration: 120,
      targetTime: 20,
      resumeAfterSeek: false,
      rate: 1,
    })
    observer.onSeeking(seeking(20))
    observer.beginPrepare(2, 'compat')
    observer.onSeekEnd({ ...seeking(20), outcome: 'cancelled', durationMs: 22 })
    observer.finish('source_changed')
    expect(events.filter((event) => event.name === 'media_prepare_completed')).toHaveLength(1)
    expect(events.filter((event) => event.name === 'playback_seek_completed')).toHaveLength(1)
  })
})

it('取消本地拖动的恢复定位不计入用户跳转', () => {
  const { observer, events } = harness()
  observer.beginPrepare(1, 'native')
  const restore = { ...seeking(32), reason: 'scrub-cancel' as const }
  observer.onSeeking(restore)
  observer.onSeekEnd({ ...restore, outcome: 'completed', durationMs: 38, currentTime: 32 })
  observer.finish('source_changed')
  expect(events.filter((e) => e.name === 'playback_seek_completed')).toHaveLength(0)
})
