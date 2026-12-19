import type { DanmakuConfig, DanmakuItem } from '../src'
import { describe, expect, it } from 'vitest'
import { DanmakuLaneAllocator, DEFAULT_DANMAKU_CONFIG } from '../src'

const config: DanmakuConfig = {
  ...DEFAULT_DANMAKU_CONFIG,
  duration: 10,
  fontSize: 20,
  displayArea: 1,
  laneGap: 12,
}
const scroll: DanmakuItem = { id: 's', time: 0, text: 'scroll', mode: 'scroll', color: '#fff' }

describe('danmaku lane allocator', () => {
  it('100% 调到 110% 后单行仍只占一轨，跳转重建保持相同行距', () => {
    const allocator = new DanmakuLaneAllocator({ ...config, fontSize: 26 })
    allocator.resize({ width: 1850, height: 1100 })
    const next = { ...config, fontSize: 29, displayArea: 0.5 }
    allocator.updateConfig(next, false)
    for (const target of [allocator, allocator.forkEmpty(next)]) {
      for (let lane = 0; lane < 14; lane++) {
        const result = target.allocate(
          { ...scroll, id: String(lane) },
          { width: 100, height: 39.15625 },
          0,
        )
        expect(result).toMatchObject({ lane, laneSpan: 1 })
        expect(result?.y).toBeCloseTo(lane * 39.15625)
      }
      expect(target.allocate(scroll, { width: 100, height: 39.15625 }, 0)).toBeNull()
    }
  })

  it.each(['scroll', 'top'] as const)('%s 缩小字号后仍避开暂停的大字弹幕', (mode) => {
    const allocator = new DanmakuLaneAllocator({ ...config, fontSize: 40 })
    allocator.resize({ width: 400, height: 135 })
    const item = { ...scroll, mode }
    const large = { width: 100, height: 54 }
    allocator.allocate(item, large, 0)
    allocator.allocate({ ...item, id: 'old' }, large, 0)
    allocator.pause('old', 0)
    allocator.updateConfig(config, false)
    expect(allocator.getMotionSnapshot('old', 11)).toMatchObject({ top: 54, bottom: 108 })
    for (const y of [0, 27, 108]) {
      const result = allocator.allocate({ ...item, id: String(y) }, { width: 100, height: 27 }, 11)
      expect(result?.y).toBe(y)
    }
  })

  it('窄屏单轨会拒绝仍可能碰撞的滚动弹幕', () => {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize({ width: 100, height: 27 })
    expect(allocator.allocate(scroll, { width: 50, height: 27 }, 0)?.lane).toBe(0)
    expect(allocator.allocate({ ...scroll, id: 'fast' }, { width: 200, height: 27 }, 5)).toBeNull()
  })

  it('前一条已经拉开且新弹幕更慢时可安全复用轨道', () => {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize({ width: 100, height: 27 })
    allocator.allocate(scroll, { width: 50, height: 27 }, 0)
    expect(allocator.allocate({ ...scroll, id: 'slow' }, { width: 10, height: 27 }, 5)?.lane).toBe(
      0,
    )
  })

  it('固定弹幕避开控制器遮挡矩形', () => {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize({
      width: 300,
      height: 100,
      exclusionRect: { left: 0, right: 300, top: 0, bottom: 27 },
    })
    const top: DanmakuItem = { ...scroll, id: 'top', mode: 'top' }
    expect(allocator.allocate(top, { width: 80, height: 27 }, 0)).toEqual({
      lane: 1,
      laneSpan: 1,
      y: 27,
    })
  })

  it.each([
    { width: 160, height: 54, metrics: { width: 80, height: 27 }, span: 1 },
    { width: 640, height: 108, metrics: { width: 220, height: 54 }, span: 2 },
    { width: 1280, height: 162, metrics: { width: 600, height: 70 }, span: 3 },
  ])('按真实宽高分配多轨包围盒 %#', ({ width, height, metrics, span }) => {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize({ width, height })
    expect(allocator.allocate(scroll, metrics, 0)).toMatchObject({ lane: 0, laneSpan: span })
  })

  it('多轨滚动弹幕占用同类弹幕的每条垂直候选', () => {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize({ width: 400, height: 81 })
    expect(allocator.allocate(scroll, { width: 100, height: 54 }, 0)).toMatchObject({
      lane: 0,
      laneSpan: 2,
    })
    expect(
      allocator.allocate({ ...scroll, id: 'next' }, { width: 100, height: 27 }, 0),
    ).toMatchObject({ lane: 2, laneSpan: 1 })
  })

  it.each(['top', 'bottom'] as const)('%s 固定弹幕与滚动弹幕可双向复用同一行', (mode) => {
    for (const fixedFirst of [true, false]) {
      const allocator = new DanmakuLaneAllocator(config)
      allocator.resize({ width: 300, height: 27 })
      const fixed: DanmakuItem = { ...scroll, id: 'fixed', mode }
      const items = fixedFirst ? [fixed, scroll] : [scroll, fixed]
      for (const item of items) {
        expect(allocator.allocate(item, { width: 100, height: 27 }, 0)?.lane).toBe(0)
      }
      expect(allocator.activeCount).toBe(2)
      // 共用行不意味着放开各自的碰撞约束。
      expect(
        allocator.allocate({ ...fixed, id: 'fixed-2' }, { width: 100, height: 27 }, 0),
      ).toBeNull()
      expect(
        allocator.allocate({ ...scroll, id: 'scroll-2' }, { width: 100, height: 27 }, 0),
      ).toBeNull()
    }
  })

  it('相同排除矩形去重且不清除已有活动占用', () => {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize({ width: 300, height: 54 })
    allocator.allocate(scroll, { width: 80, height: 27 }, 0)
    const rect = { left: 0, right: 300, top: 27, bottom: 54 }
    expect(allocator.updateExclusionRect(rect)).toBe(true)
    expect(allocator.updateExclusionRect({ ...rect })).toBe(false)
    expect(allocator.activeCount).toBe(1)
  })
})

it('小窗口按实际高度保底一轨，仍遵守遮挡和容器边界', () => {
  const allocator = new DanmakuLaneAllocator({ ...config, fontSize: 52, displayArea: 0.1 })
  const metrics = { width: 104, height: 70.2 }
  allocator.resize({ width: 960, height: 540 })
  expect(allocator.allocate(scroll, metrics, 0)?.lane).toBe(0)
  allocator.resize({ width: 960, height: 70 })
  expect(allocator.allocate(scroll, metrics, 0)).toBeNull()
  allocator.resize({
    width: 960,
    height: 540,
    exclusionRect: { top: 20, bottom: 50, left: 0, right: 960 },
  })
  expect(allocator.allocate(scroll, metrics, 0)).toBeNull()
})
