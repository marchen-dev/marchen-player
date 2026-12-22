import { EncodedPacket } from 'mediabunny'
import { expect, it, vi } from 'vitest'
import { NearestKeyframe } from '../preview/nearest-keyframe'

const packet = (time: number) => new EncodedPacket(new Uint8Array([1]), 'key', time, 1 / 24)
const before = packet(10)
const after = packet(20)
const source = () => ({
  getKeyPacket: vi.fn(async (): Promise<EncodedPacket | null> => before),
  getNextKeyPacket: vi.fn(async (): Promise<EncodedPacket | null> => after),
  getFirstKeyPacket: vi.fn(async () => before),
})

it('跨中点选择最近关键帧，等距选前帧，往返滑动只读取一对包', async () => {
  const packets = source()
  const reader = new NearestKeyframe(packets, false)
  expect(await reader.find(18)).toBe(after)
  expect(await reader.find(15)).toBe(before)
  expect(await reader.find(15.01)).toBe(after)
  expect(await reader.find(11)).toBe(before)
  expect(packets.getKeyPacket).toHaveBeenCalledTimes(1)
  expect(packets.getNextKeyPacket).toHaveBeenCalledTimes(1)
})
it('片头、正好命中、片尾及后帧读取失败时复用可用关键帧', async () => {
  const packets = source()
  packets.getKeyPacket.mockResolvedValueOnce(null)
  const reader = new NearestKeyframe(packets, false)
  expect(await reader.find(0)).toBe(before)
  expect(await reader.find(10)).toBe(before)
  expect(packets.getNextKeyPacket).not.toHaveBeenCalled()
  packets.getNextKeyPacket.mockRejectedValueOnce(new Error('read')).mockResolvedValueOnce(null)
  expect(await reader.find(18)).toBe(before)
  expect(await reader.find(19)).toBe(before)
  expect(await reader.find(21)).toBe(before)
  expect(packets.getNextKeyPacket).toHaveBeenCalledTimes(2)
})
it('远程下一包超时时立即使用前帧，迟到的查询不堆积', async () => {
  vi.useFakeTimers()
  try {
    const packets = source()
    const pending = Promise.withResolvers<EncodedPacket>()
    packets.getNextKeyPacket.mockReturnValueOnce(pending.promise)
    const reader = new NearestKeyframe(packets, true)
    const result = reader.find(18)
    await vi.advanceTimersByTimeAsync(60)
    expect(await result).toBe(before)
    expect(await reader.find(19)).toBe(before)
    expect(packets.getNextKeyPacket).toHaveBeenCalledTimes(1)
    pending.resolve(after)
    await vi.advanceTimersByTimeAsync(0)
    expect(await reader.find(17)).toBe(after)
  } finally {
    vi.useRealTimers()
  }
})
