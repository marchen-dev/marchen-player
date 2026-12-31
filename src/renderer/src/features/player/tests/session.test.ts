import type { Player, PlayerSnapshot } from '@marchen-dev/player'
import { expect, it, vi } from 'vitest'
import { appTrack, PlayerRuntime, wantsPlayback } from '../session/runtime'
vi.mock('@renderer/services/telemetry/operational-errors', () => ({
  reportOperationalError: vi.fn(),
}))
vi.mock('@renderer/services/telemetry/player-actions', () => ({ recordPlayerAction: vi.fn() }))
function fixture() {
  const listeners = new Set<() => void>()
  let snapshot: Partial<PlayerSnapshot> = {
    sessionId: 7,
    status: 'ready',
    engine: 'native',
    duration: 180,
    currentTime: 25,
    playbackRate: 1,
    canPlay: true,
    paused: true,
  }
  const player = {
    getSnapshot: () => snapshot,
    getCurrentTime: () => 25.1,
    getVideoElement: () => null,
    subscribe: (cb: () => void) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    on: () => () => {},
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    seekBy: vi.fn(async (_delta: number) => {}),
    togglePlayback: vi.fn(async () => {}),
    beginScrub: vi.fn<Player['beginScrub']>(),
    setMuted: vi.fn(),
  }
  const runtime = new PlayerRuntime(player as unknown as Player, 'test', 'test')
  function update(next: Partial<PlayerSnapshot>) {
    snapshot = { ...snapshot, ...next }
    listeners.forEach((fn) => fn())
  }
  update({})
  return { runtime, player, update }
}
it('连续定位直接投影最新落点，恢复后从实时音频时钟取值', () => {
  const { runtime, update } = fixture()
  for (const seekTarget of [120, 60, 110]) {
    update({ status: 'seeking', seekTarget })
    expect(runtime.state).toMatchObject({
      status: 'seeking',
      targetTime: seekTarget,
      resumeAfterSeek: false,
    })
    expect(runtime.clock.snapshot().currentTime).toBe(seekTarget)
  }
  update({ status: 'paused', seekTarget: undefined, currentTime: 25 })
  expect(runtime.clock.now()).toBe(25.1)
})
it('失败后重试保留最后播放快照，重新打开会清除错误', () => {
  const { runtime, update } = fixture()
  update({ status: 'playing', paused: false, currentTime: 45 })
  update({ status: 'error', engine: null, canPlay: false, currentTime: 0 })
  runtime.fail({ message: 'offline', recoverable: true, code: 'network' })
  expect(runtime.lastSnapshot.currentTime).toBe(45)
  expect(runtime.state.status).toBe('error')
  update({ status: 'opening', engine: 'compat' })
  expect(runtime.state.status).toBe('loading')
})
it('销毁按 UI、弹幕、字幕、观察者顺序释放，旧事件不能写入', () => {
  const { runtime, update } = fixture()
  const order: string[] = []
  for (const phase of ['observer', 'subtitle', 'danmaku', 'ui-frame'] as const)
    runtime.registerDisposer(phase, () => {
      order.push(phase)
      if (phase === 'subtitle') throw new Error('test')
    })
  const previous = runtime.state
  runtime.destroy()
  runtime.destroy()
  update({ status: 'playing' })
  expect(runtime.state).toBe(previous)
  expect(order).toEqual(['ui-frame', 'danmaku', 'subtitle', 'observer'])
})
it('示例被自动播放策略阻止后仅静音重试一次', async () => {
  const { runtime, player } = fixture()
  player.play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
  await runtime.start(true)
  expect(player.setMuted).toHaveBeenCalledWith(true)
  expect(player.play).toHaveBeenCalledTimes(2)
})
it('映射历史记录时保留容器轨道编号', () => {
  expect(
    appTrack(
      {
        id: 'audio-7',
        empty: true,
        number: 3,
        name: null,
        language: 'ja',
        channels: 2,
        codec: 'aac',
        default: false,
      },
      0,
    ),
  ).toMatchObject({ id: 7, label: '音轨 3', empty: true })
})

it('快进保留相对位移，拖动结束只调用 SDK 的提交或取消', async () => {
  const { runtime, player } = fixture()
  const drag = { move: vi.fn(), commit: vi.fn(async () => {}), cancel: vi.fn(async () => {}) }
  player.beginScrub.mockReturnValue(drag)
  runtime.commands.seekBy(5)
  runtime.commands.seekBy(5)
  runtime.commands.seekBy(-5)
  expect(player.seekBy.mock.calls).toEqual([[5], [5], [-5]])
  const gesture = runtime.beginScrub()!
  gesture.move(42)
  gesture.finish(0)
  expect(drag.move).toHaveBeenCalledWith(42)
  expect(drag.commit).toHaveBeenCalledExactlyOnceWith(0)
  runtime.beginScrub()!.finish()
  expect(drag.cancel).toHaveBeenCalledOnce()
  await runtime.commands.togglePlayback()
  expect(player.togglePlayback).toHaveBeenCalledOnce()
  expect(player.play).not.toHaveBeenCalled()
  expect(player.pause).not.toHaveBeenCalled()
})
it('失败快照只对同一 SDK 会话恢复定位目标，后续打开失败不覆盖原进度', () => {
  const { runtime, update } = fixture()
  const lastError = {
    sessionId: 7,
    code: 'network' as const,
    engine: 'native' as const,
    currentTime: 24,
    targetTime: 75,
    details: {},
    message: 'lease',
  }
  update({ status: 'seeking', seekTarget: 70, paused: false })
  update({ status: 'error', canPlay: false, seekTarget: undefined, paused: true, lastError })
  expect(runtime.lastSnapshot).toMatchObject({ currentTime: 24, seekTarget: 75, paused: false })
  update({
    sessionId: 8,
    status: 'error',
    lastError: { ...lastError, sessionId: 8, targetTime: 0 },
  })
  expect(runtime.lastSnapshot.seekTarget).toBe(75)
})

it.each(['play', 'pause'] as const)('拖动临时暂停时按最后的 %s 意图续租', (playbackIntent) => {
  const { runtime, update } = fixture()
  update({ status: 'seeking', paused: true, playbackIntent, seekTarget: 61 })
  expect(runtime.state).toMatchObject({ resumeAfterSeek: playbackIntent === 'play' })
  update({
    status: 'error',
    canPlay: false,
    playbackIntent: 'pause',
    lastError: {
      playbackIntent,
      sessionId: 7,
      engine: 'native',
      currentTime: 24,
      targetTime: 61,
      code: 'network',
      details: { nativeCode: 2 },
      message: 'expired',
    },
  })
  expect(wantsPlayback(runtime.lastSnapshot)).toBe(playbackIntent === 'play')
  expect(runtime.lastSnapshot.seekTarget).toBe(61)
})

it.each(['pause', 'toggle', 'reopen'])(
  '自动播放拒绝晚于 %s 时不能再静音或抢回播放',
  async (action) => {
    const { runtime, player, update } = fixture()
    let reject!: (error: Error) => void
    player.play.mockImplementationOnce(
      () =>
        new Promise<void>((_, fail) => {
          reject = fail
        }),
    )
    const initial = runtime.start(true)
    if (action === 'pause') runtime.commands.pause()
    if (action === 'toggle') await runtime.commands.togglePlayback()
    if (action === 'reopen') {
      update({ status: 'opening', canPlay: false, sessionId: 8 })
      update({ status: 'ready', canPlay: true })
    }
    reject(new DOMException('blocked', 'NotAllowedError'))
    await initial
    runtime.retryBlockedAutoplay()
    expect(player.setMuted).not.toHaveBeenCalled()
    expect(player.play).toHaveBeenCalledOnce()
  },
)

it('已销毁会话的迟到指令不能操作复用播放器上的新媒体', () => {
  const { runtime, player } = fixture()
  runtime.destroy()
  runtime.commands.pause()
  runtime.commands.setMuted(true)
  runtime.beginScrub()
  expect(player.pause).not.toHaveBeenCalled()
  expect(player.setMuted).not.toHaveBeenCalled()
  expect(player.beginScrub).not.toHaveBeenCalled()
})

it('重叠弹窗只暂停一次，最后一个关闭后恢复播放', () => {
  const { runtime, player, update } = fixture()
  update({ status: 'playing', paused: false })
  const closeMatch = runtime.pauseForDialog()
  expect(player.pause).toHaveBeenCalledTimes(1)
  update({ status: 'paused', paused: true })
  const closeConfirm = runtime.pauseForDialog()
  closeMatch()
  expect(player.play).not.toHaveBeenCalled()
  closeConfirm()
  expect(player.play).toHaveBeenCalledTimes(1)
})

it('打开弹窗前已暂停，关闭后保持暂停', () => {
  const { runtime, player } = fixture()
  const close = runtime.pauseForDialog()
  close()
  expect(player.pause).not.toHaveBeenCalled()
  expect(player.play).not.toHaveBeenCalled()
})

it.each(['pause', 'change', 'destroy', 'ended'])('弹窗关闭时不覆盖后续状态 %s', (action) => {
  const { runtime, player, update } = fixture()
  update({ status: 'playing', paused: false })
  const close = runtime.pauseForDialog()
  update({ status: 'paused', paused: true })
  if (action === 'pause') runtime.commands.pause()
  if (action === 'change') update({ sessionId: 8 })
  if (action === 'destroy') runtime.destroy()
  if (action === 'ended') update({ status: 'ended' })
  close()
  expect(player.play).not.toHaveBeenCalled()
})

it('匹配弹窗早于视频就绪时，自动播放等到关闭后再开始', async () => {
  const { runtime, player, update } = fixture()
  update({ status: 'opening', canPlay: false })
  const close = runtime.pauseForDialog()
  update({ status: 'ready', canPlay: true })
  await runtime.start()
  expect(player.play).not.toHaveBeenCalled()
  close()
  expect(player.play).toHaveBeenCalledTimes(1)
})
