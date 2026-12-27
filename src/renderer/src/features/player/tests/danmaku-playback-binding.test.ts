import type { PlaybackState } from '@renderer/features/player/session/types'
import { describe, expect, it, vi } from 'vitest'
import { bindDanmakuPlayback } from '../danmaku/playback-binding'
describe('同步播放状态衔接', () => {
  const source = { id: 'a', url: 'a.mp4' }
  const timed = { source, currentTime: 113, duration: 200, rate: 2 }
  const setupBinding = () => {
    let state: PlaybackState = { status: 'paused', ...timed }
    const listeners = new Set<() => void>()
    const presentation = { buffering: false }
    const runtime = {
      presentation,
      get state() {
        return state
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener)
        return () => {
          listeners.delete(listener)
        }
      },
    }
    const renderer = {
      play: vi.fn(),
      pause: vi.fn(),
      setRate: vi.fn(),
      seek: vi.fn(),
      restoreAfterSeek: vi.fn(),
      reset: vi.fn(),
    }
    const dispose = bindDanmakuPlayback(runtime, renderer)
    return {
      renderer,
      presentation,
      dispose,
      emit: (next: PlaybackState) => {
        state = next
        listeners.forEach((listener) => listener())
      },
    }
  }
  it('播放进度更新不重播动画，缓冲只冻结一次，结束后恢复一次', () => {
    const { renderer, presentation, emit } = setupBinding()
    renderer.pause.mockClear()
    const playing = { ...timed, status: 'playing' as const }
    emit(playing)
    emit({ ...playing, currentTime: 114 })
    presentation.buffering = true
    emit(playing)
    emit(playing)
    expect(renderer.pause).toHaveBeenCalledTimes(1)
    expect(renderer.play).toHaveBeenCalledTimes(1)
    presentation.buffering = false
    emit(playing)
    emit(playing)
    expect(renderer.play).toHaveBeenCalledTimes(2)
    expect(renderer.setRate).toHaveBeenCalledTimes(1)
    expect(renderer.restoreAfterSeek).not.toHaveBeenCalled()
  })

  it('同一任务内 seeking→paused 也恢复最终落点，保留暂停和倍速', () => {
    const { renderer, emit } = setupBinding()
    emit({
      status: 'seeking',
      source,
      targetTime: 112,
      duration: 200,
      rate: 2,
      resumeAfterSeek: false,
    })
    emit({ status: 'paused', ...timed })
    expect(renderer.seek).toHaveBeenCalledWith(112)
    expect(renderer.restoreAfterSeek).toHaveBeenCalledExactlyOnceWith(113)
    expect(renderer.setRate).toHaveBeenLastCalledWith(2)
    expect(renderer.play).not.toHaveBeenCalled()
    emit({ status: 'paused', ...timed })
    expect(renderer.restoreAfterSeek).toHaveBeenCalledTimes(1)
  })
  it('连续目标仅完成最新落点，换源后不再提交旧 seek', () => {
    const { renderer, emit, dispose } = setupBinding()
    for (const targetTime of [30, 60])
      emit({ status: 'seeking', source, targetTime, duration: 200, rate: 2, resumeAfterSeek: true })
    emit({ status: 'playing', ...timed, currentTime: 60 })
    expect(renderer.restoreAfterSeek).toHaveBeenCalledExactlyOnceWith(60)
    emit({
      status: 'seeking',
      source,
      targetTime: 90,
      duration: 200,
      rate: 2,
      resumeAfterSeek: false,
    })
    emit({ status: 'loading', source: { id: 'b', url: 'b.mp4' } })
    emit({ status: 'paused', ...timed, source: { id: 'b', url: 'b.mp4' } })
    expect(renderer.reset).toHaveBeenCalledTimes(1)
    expect(renderer.restoreAfterSeek).toHaveBeenCalledTimes(1)
    dispose()
    emit({ status: 'idle' })
    expect(renderer.reset).toHaveBeenCalledTimes(1)
  })
  it('同一来源换 transport 的 loading 保留待恢复状态', () => {
    const { renderer, emit } = setupBinding()
    emit({
      status: 'seeking',
      source,
      targetTime: 113,
      duration: 200,
      rate: 2,
      resumeAfterSeek: false,
    })
    emit({ status: 'loading', source })
    expect(renderer.reset).not.toHaveBeenCalled()
    emit({ status: 'ready', ...timed })
    expect(renderer.restoreAfterSeek).toHaveBeenCalledExactlyOnceWith(113)
  })
})
