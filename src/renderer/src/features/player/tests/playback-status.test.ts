import { describe, expect, it } from 'vitest'
import { playbackStatus } from '../status/playback-status'
import { canRenewSource, rebufferSeconds } from '../status/recovery-policy'

const playing = {
  status: 'playing',
  paused: false,
  buffering: false,
  switchingEngine: false,
} as const
const seeking = { ...playing, status: 'seeking', seekTarget: 12 } as const
const engine = { switching: false }
describe('播放状态提示', () => {
  it('准备立即显示，主动暂停、正常播放和拖动时不显示', () => {
    expect(playbackStatus({ ...playing, status: 'opening' }, engine, false)).toEqual({
      kind: 'preparing',
      delay: 0,
    })
    expect(playbackStatus(playing, engine, false)).toBeNull()
    expect(
      playbackStatus(
        { ...playing, status: 'paused', paused: true, buffering: true },
        engine,
        false,
      ),
    ).toBeNull()
    expect(playbackStatus(seeking, engine, true)).toBeNull()
  })
  it('远程优先播放在连接和开核时共用延迟，缓冲、重连仍沿用原策略', () => {
    for (const status of ['idle', 'opening'] as const) {
      expect(playbackStatus({ ...playing, status }, engine, false, true)).toEqual({
        kind: 'preparing',
        delay: 500,
      })
    }
    expect(playbackStatus(playing, engine, false, true)).toBeNull()
    expect(playbackStatus({ ...playing, buffering: true }, engine, false, true)?.delay).toBe(800)
    expect(playbackStatus(playing, { ...engine, reconnecting: true }, false, true)?.delay).toBe(0)
  })
  it('暂停定位仍可提示，连续定位的延时绑定到最后目标', () => {
    expect(playbackStatus({ ...seeking, paused: true }, engine, false)).toEqual({
      kind: 'buffering',
      delay: 500,
      target: 12,
    })
    expect(playbackStatus({ ...seeking, seekTarget: 16 }, engine, false)?.target).toBe(16)
    expect(playbackStatus({ ...playing, buffering: true }, engine, false)).toEqual({
      kind: 'buffering',
      delay: 800,
    })
  })
  it('切轨、切核和重连优先于缓冲，失败时只显示错误', () => {
    expect(playbackStatus(seeking, { switching: true, switchingAudio: true }, false)?.kind).toBe(
      'changingAudio',
    )
    expect(playbackStatus(seeking, { switching: true }, false)?.kind).toBe('changingEngine')
    expect(
      playbackStatus({ ...playing, status: 'error' }, { ...engine, reconnecting: true }, false)
        ?.kind,
    ).toBe('reconnecting')
    expect(playbackStatus(seeking, { ...engine, error: 'x' }, false)).toBeNull()
  })
})
it('仅桌面远程源可续租一次，直链鉴权错误、文件变化与无效区间不续租', () => {
  const expired = { code: 'network', httpStatus: 410 } as const
  expect(canRenewSource('remote-url', expired, false)).toBe(true)
  expect(canRenewSource('remote-url', expired, true)).toBe(false)
  expect(canRenewSource('web-file', expired, false)).toBe(false)
  expect(canRenewSource('remote-url', { ...expired, httpStatus: 403 }, false)).toBe(false)
  expect(canRenewSource('provider-item', { ...expired, httpStatus: 403 }, false)).toBe(true)
  expect(canRenewSource('provider-item', { code: 'source_changed' }, false)).toBe(false)
  expect(canRenewSource('remote-url', { code: 'range' }, false)).toBe(false)
  expect(canRenewSource('remote-url', { ...expired, httpStatus: 503 }, false)).toBe(false)
})

describe('远程卡顿恢复', () => {
  const stalled = { ...playing, playbackIntent: 'play' as const, buffering: true, playbackRate: 1 }
  it('首次起播、定位、切核、用户暂停时不延迟', () => {
    expect(rebufferSeconds(stalled, false)).toBe(0)
    expect(rebufferSeconds({ ...stalled, ...seeking, buffering: true }, true)).toBe(0)
    expect(rebufferSeconds({ ...stalled, switchingEngine: true }, true)).toBe(0)
    expect(rebufferSeconds({ ...stalled, paused: true }, true)).toBe(0)
    expect(rebufferSeconds({ ...stalled, playbackIntent: 'pause' }, true)).toBe(0)
    expect(rebufferSeconds({ ...stalled, buffering: false }, true)).toBe(0)
  })
  it('正常播放耗尽后，按倍速积累两秒数据', () => {
    expect(rebufferSeconds(stalled, true)).toBe(2)
    expect(rebufferSeconds({ ...stalled, playbackRate: 1.5 }, true)).toBe(3)
  })
})
