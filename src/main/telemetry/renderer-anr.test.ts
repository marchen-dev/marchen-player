import type { BrowserWindow } from 'electron'
import { EventEmitter } from 'node:events'
import {
  PLAYER_ACTION_CHANNEL,
  RENDERER_HEARTBEAT_CHANNEL,
} from '@marchen-dev/shared/constants/telemetry'
import * as Sentry from '@sentry/electron/main'
import { app, powerMonitor } from 'electron'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { monitorRenderer } from './renderer-anr'

const setContext = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({
  powerMonitor: new EventEmitter(),
  app: { getAppMetrics: vi.fn(() => []) },
}))
vi.mock('@main/lib/diagnostic-log', () => ({ writeLog: vi.fn() }))
vi.mock('@sentry/electron/main', () => ({
  isInitialized: () => true,
  getGlobalScope: () => ({ setContext }),
  defaultStackParser: () => [{ function: 'blocked' }],
  captureEvent: vi.fn(),
  logger: { info: vi.fn() },
}))

function setup() {
  const collect = vi.fn<() => Promise<string>>().mockResolvedValue('at blocked (app.js:1:1)')
  const contents = Object.assign(new EventEmitter(), {
    ipc: new EventEmitter(),
    mainFrame: { collectJavaScriptCallStack: collect },
    getOSProcessId: () => 42,
    isDestroyed: () => false,
  })
  const window = Object.assign(new EventEmitter(), {
    webContents: contents,
    isVisible: () => true,
    isMinimized: () => false,
    isDestroyed: () => false,
  })
  monitorRenderer(window as unknown as BrowserWindow)
  const beat = (state: object | null = {}) =>
    contents.ipc.emit(RENDERER_HEARTBEAT_CHANNEL, { senderFrame: contents.mainFrame }, state)
  return { beat, contents, window, collect }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
})
afterEach(() => {
  vi.useRealTimers()
  powerMonitor.removeAllListeners()
})

it('正常心跳不采样，持续失联只报一次，恢复后可以再次捕获', async () => {
  const { beat, collect } = setup()
  for (let i = 0; i < 10; i++) {
    beat({ current_time: i })
    await vi.advanceTimersByTimeAsync(1000)
  }
  expect(app.getAppMetrics).not.toHaveBeenCalled()
  expect(collect).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(30000)
  expect(collect).toHaveBeenCalledTimes(5)
  expect(Sentry.captureEvent).toHaveBeenCalledTimes(1)
  const first = vi.mocked(Sentry.captureEvent).mock.calls[0][0].contexts?.renderer_anr
  expect(first).toMatchObject({ current_time: 9, sample_count: 5 })
  beat()
  expect(Sentry.logger.info).toHaveBeenCalledWith(
    'renderer_anr_recovered',
    expect.objectContaining({ incident_id: first?.incident_id }),
  )
  await vi.advanceTimersByTimeAsync(5500)
  expect(Sentry.captureEvent).toHaveBeenCalledTimes(2)
})

it('原生抓栈不返回时仍在有限时间内上报', async () => {
  const { beat, collect } = setup()
  collect.mockImplementation(() => new Promise(() => {}))
  beat()
  await vi.advanceTimersByTimeAsync(5200)
  expect(collect).toHaveBeenCalledOnce()
  expect(Sentry.captureEvent).toHaveBeenCalledWith(
    expect.objectContaining({
      tags: expect.objectContaining({ anr_stack: 'false' }),
    }),
  )
})

it('隐藏、最小化、锁屏、休眠、重载和退出不报卡死', async () => {
  const { beat, contents, window } = setup()
  for (const stop of [
    () => beat(null),
    () => window.emit('minimize'),
    () => window.emit('hide'),
    () => contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false }),
    () => contents.emit('render-process-gone'),
  ]) {
    beat()
    stop()
    await vi.advanceTimersByTimeAsync(6000)
  }
  for (const [start, end] of [
    ['lock-screen', 'unlock-screen'],
    ['suspend', 'resume'],
  ]) {
    beat()
    powerMonitor.emit(start)
    beat()
    await vi.advanceTimersByTimeAsync(6000)
    powerMonitor.emit(end)
  }
  beat()
  contents.emit('destroyed')
  await vi.advanceTimersByTimeAsync(6000)
  expect(powerMonitor.listenerCount('suspend')).toBe(0)
  expect(Sentry.captureEvent).not.toHaveBeenCalled()
})

it('页面内跳转不打断检测，抓栈失败时仍然上报', async () => {
  const { beat, contents, collect } = setup()
  collect.mockRejectedValue(new Error('unavailable'))
  beat()
  contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true })
  await vi.advanceTimersByTimeAsync(5100)
  expect(Sentry.captureEvent).toHaveBeenCalledOnce()
})

it('仅保留主页面最近十次操作，在超时那一刻固定快照，换页清空', async () => {
  const { beat, contents } = setup()
  const action = (n: number) =>
    contents.ipc.emit(PLAYER_ACTION_CHANNEL, { senderFrame: contents.mainFrame }, 'seek', n)
  beat()
  for (let n = 0; n < 12; n++) action(n)
  contents.ipc.emit(PLAYER_ACTION_CHANNEL, { senderFrame: {} }, 'seek', 99)
  expect(setContext).toHaveBeenCalledTimes(12)
  const latest = setContext.mock.lastCall?.[1].recent
  expect(latest).toHaveLength(10)
  expect(latest[0]).toMatch(/ seek 2$/)
  expect(latest[9]).toMatch(/ seek 11$/)
  await vi.advanceTimersByTimeAsync(5001)
  action(12)
  await vi.advanceTimersByTimeAsync(500)
  expect(vi.mocked(Sentry.captureEvent).mock.calls[0][0].contexts?.player_actions).toEqual({
    recent: latest,
  })
  contents.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
  expect(setContext).toHaveBeenLastCalledWith('player_actions', null)
})
