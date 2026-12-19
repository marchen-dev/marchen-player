import { expect, it } from 'vitest'
import { DisplayTiming, FrameWaitWindow } from '../compat/playback-timing'

it('按实际时间估算画面相对音频的偏差，兼容源帧和生成流时间戳', () => {
  const timing = new DisplayTiming()
  timing.submit(50_000, 10_000_000)
  timing.observe(50_000, 1000)
  expect(timing.offsetMs(10.1, 2, 1030)).toBeCloseTo(-20)
  timing.submit(70_000, 10_160_000)
  timing.observe(10_160_000, 1050)
  expect(timing.offsetMs(10.14, 1, 1050)).toBeCloseTo(20)
  expect(timing.offsetMs(10.14, 1, 1400)).toBeUndefined()
})

it('跳转后的过期回调和窗口外的帧不产生读数', () => {
  const timing = new DisplayTiming()
  timing.submit(100, 200)
  timing.reset()
  timing.observe(100, 1)
  expect(timing.offsetMs(0, 1, 1)).toBeUndefined()
  for (let i = 0; i < 13; i++) timing.submit(i, i + 100)
  timing.observe(0, 1)
  expect(timing.offsetMs(0, 1, 1)).toBeUndefined()
})

it('取帧 P95 使用最近 120 次有效请求，定位后重新采样', () => {
  const waits = new FrameWaitWindow()
  waits.add(Number.NaN)
  for (let i = 1; i <= 19; i++) waits.add(i)
  expect(waits.p95()).toBeUndefined()
  waits.add(500)
  expect(waits.p95()).toBe(19)
  for (let i = 0; i < 120; i++) waits.add(1)
  expect(waits.p95()).toBe(1)
  waits.reset()
  expect(waits.p95()).toBeUndefined()
})
