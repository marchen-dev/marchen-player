import type { Player, PlayerSnapshot } from '@marchen/player'
import { expect, it, vi } from 'vitest'
import { appTrack, PlayerRuntime } from '../session/runtime'
vi.mock('@renderer/services/telemetry/operational-errors', () => ({
  reportOperationalError: vi.fn(),
}))
vi.mock('@renderer/services/telemetry/player-actions', () => ({ recordPlayerAction: vi.fn() }))
function fixture() {
  const listeners = new Set<() => void>()
  let snapshot: Partial<PlayerSnapshot> = {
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
        number: 3,
        name: null,
        language: 'ja',
        channels: 2,
        codec: 'aac',
        default: false,
      },
      0,
    ),
  ).toMatchObject({ id: 7, label: '音轨 3' })
})
