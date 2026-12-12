import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ScreenshotCardTimer } from '../screenshot/card-timer'

describe('截图卡片计时', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const create = (duration: number | null) => {
    const onExpire = vi.fn()
    const timer = new ScreenshotCardTimer(duration, onExpire, () => Date.now())
    return { timer, onExpire }
  }

  it('到停留时间后关闭', () => {
    const { onExpire } = create(10_000)
    vi.advanceTimersByTime(9_999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('悬停期间暂停，移开后至少再停留 3 秒', () => {
    const { timer, onExpire } = create(10_000)
    vi.advanceTimersByTime(8_000)
    timer.hold('hover')
    vi.advanceTimersByTime(20_000)
    expect(onExpire).not.toHaveBeenCalled()
    timer.release('hover')
    vi.advanceTimersByTime(2_999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('剩余时间多于 3 秒时按剩余时间继续', () => {
    const { timer, onExpire } = create(10_000)
    vi.advanceTimersByTime(2_000)
    timer.hold('hover')
    timer.release('hover')
    vi.advanceTimersByTime(7_999)
    expect(onExpire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('悬停与保存对话框都解除后才继续', () => {
    const { timer, onExpire } = create(5_000)
    timer.hold('hover')
    timer.hold('dialog')
    timer.release('hover')
    vi.advanceTimersByTime(60_000)
    expect(onExpire).not.toHaveBeenCalled()
    timer.release('dialog')
    vi.advanceTimersByTime(5_000)
    expect(onExpire).toHaveBeenCalledOnce()
  })

  it('不自动关闭时永不到期', () => {
    const { timer, onExpire } = create(null)
    timer.hold('hover')
    timer.release('hover')
    vi.advanceTimersByTime(3_600_000)
    expect(onExpire).not.toHaveBeenCalled()
  })

  it('释放后不再触发', () => {
    const { timer, onExpire } = create(1_000)
    timer.dispose()
    vi.advanceTimersByTime(5_000)
    expect(onExpire).not.toHaveBeenCalled()
  })
})
