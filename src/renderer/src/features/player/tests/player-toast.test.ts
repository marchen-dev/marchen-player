import type { ActiveNotice, PlayerNotice } from '../toast/queue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PlayerToastQueue } from '../toast/queue'

describe('播放器单提示队列', () => {
  let active: ActiveNotice | null
  let queue: PlayerToastQueue
  beforeEach(() => {
    vi.useFakeTimers()
    active = null
    queue = new PlayerToastQueue((item) => {
      active = item
    })
  })
  afterEach(() => {
    queue.clear()
    vi.useRealTimers()
  })
  const push = (key: string, kind: PlayerNotice['kind'] = 'action') =>
    queue.push({ key, kind, message: key })
  it.each([
    ['success', 1800],
    ['info', 2500],
    ['error', 3500],
    ['action', 5000],
    ['guide', 8000],
  ] as const)('%s 默认展示 %i 毫秒', (kind, duration) => {
    push('test', kind)
    vi.advanceTimersByTime(duration - 1)
    expect(active?.key).toBe('test')
    vi.advanceTimersByTime(1)
    expect(active).toBeNull()
  })
  it('新失败打断撤销，恢复后只显示剩余时间', () => {
    push('undo')
    vi.advanceTimersByTime(2000)
    push('save', 'error')
    expect(active?.key).toBe('save')
    vi.advanceTimersByTime(3500)
    expect(active?.key).toBe('undo')
    vi.advanceTimersByTime(2999)
    expect(active?.key).toBe('undo')
    vi.advanceTimersByTime(1)
    expect(active).toBeNull()
  })
  it('复制去重并重新计时，被抢占后不补弹', () => {
    push('copy', 'success')
    vi.advanceTimersByTime(1400)
    push('copy', 'success')
    vi.advanceTimersByTime(1000)
    expect(active?.key).toBe('copy')
    push('error', 'error')
    vi.advanceTimersByTime(3500)
    expect(active).toBeNull()
  })
  it('键盘和鼠标各自锁定，解除全部交互后才允许抢占', () => {
    push('undo')
    const id = active!.id
    queue.hold(id, 'pointer', true)
    queue.hold(id, 'focus', true)
    push('error', 'error')
    queue.hold(id, 'pointer', false)
    vi.advanceTimersByTime(5500)
    expect(active?.key).toBe('undo')
    queue.hold(id, 'focus', false)
    expect(active?.key).toBe('error')
    queue.dismiss(id)
    expect(active?.key).toBe('error')
  })
  it('同级先进先出，等待不超过三条，替换过期回调', () => {
    push('save', 'error')
    for (const key of ['a', 'b', 'c', 'd']) push(key)
    queue.push({ key: 'b', kind: 'action', message: 'new' })
    const displayed: string[] = []
    for (let i = 0; i < 4; i++) {
      if (!active) break
      displayed.push(active.message)
      queue.dismiss(active.id)
    }
    expect(active).toBeNull()
    expect(displayed).toEqual(['save', 'a', 'c', 'new'])
  })
  it('等待时过期的反馈不再显示，重试完成可撤销旧失败提示', () => {
    push('error', 'error')
    push('copy', 'success')
    push('match')
    queue.remove('match')
    queue.hold(active!.id, 'pointer', true)
    vi.advanceTimersByTime(200)
    queue.hold(active!.id, 'pointer', false)
    vi.advanceTimersByTime(3500)
    expect(active).toBeNull()
  })
  it('换片清空等待、交互锁和定时器，不受上一片关闭事件影响', () => {
    push('undo')
    const id = active!.id
    queue.hold(id, 'pointer', true)
    push('guide', 'guide')
    queue.clear()
    push('new', 'success')
    queue.dismiss(id)
    expect(active?.key).toBe('new')
    vi.advanceTimersByTime(2000)
    expect(active).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
  it('未匹配提示超时、操作和切换视频不记忆，仅关闭按钮触发一次', () => {
    const onCloseClick = vi.fn()
    const show = () =>
      queue.push({ key: 'unmatched', kind: 'guide', message: '未匹配', onCloseClick })
    show()
    vi.advanceTimersByTime(7999)
    expect(active?.key).toBe('unmatched')
    vi.advanceTimersByTime(1)
    expect(active).toBeNull()
    show()
    queue.dismiss(active!.id)
    show()
    const stale = active!.id
    queue.clear()
    show()
    queue.closeByButton(stale)
    expect(onCloseClick).not.toHaveBeenCalled()
    const id = active!.id
    queue.closeByButton(id)
    queue.closeByButton(id)
    expect(active).toBeNull()
    expect(onCloseClick).toHaveBeenCalledOnce()
  })
})
