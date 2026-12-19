import { expect, it, vi } from 'vitest'
import { VideoQueue, videoQueueLimit } from '../compat/video-queue'

function frame(timestamp: number) {
  return {
    type: 'video' as const,
    id: 1,
    generation: 1,
    timestamp,
    duration: 1 / 24,
    rotation: 0,
    frame: { close: vi.fn() } as unknown as VideoFrame,
  }
}

it('按 10-bit 内存估算限制 1080p、4K 和超大画面的预取数量', () => {
  expect(videoQueueLimit(1920, 1080)).toBe(4)
  expect(videoQueueLimit(3840, 2160)).toBe(2)
  expect(videoQueueLimit(7680, 4320)).toBe(1)
})

it('画面全部过期仍交付最新帧，片尾不丢最后画面', () => {
  const queue = new VideoQueue()
  const frames = [1, 2, 3].map(frame)
  frames.forEach((f) => queue.push(f))
  queue.push({ ...frames[2], frame: null })
  expect(queue.ended).toBe(true)
  expect(queue.takeDue(10)).toBe(frames[2])
  expect(queue.length).toBe(0)
  expect(frames[0].frame.close).toHaveBeenCalledOnce()
  expect(frames[1].frame.close).toHaveBeenCalledOnce()
  expect(frames[2].frame.close).not.toHaveBeenCalled()
})

it('写入中不并发提交，跳转只释放仍在排队的帧', () => {
  const queue = new VideoQueue()
  const [a, b] = [1, 2].map(frame)
  queue.push(a)
  queue.push(b)
  expect(queue.takeDue(0)).toBeUndefined()
  expect(queue.takeDue(1)).toBe(a)
  queue.presenting = true
  expect(queue.takeDue(3)).toBeUndefined()
  queue.clear()
  queue.clear()
  expect(b.frame.close).toHaveBeenCalledOnce()
  expect(a.frame.close).not.toHaveBeenCalled()
})
