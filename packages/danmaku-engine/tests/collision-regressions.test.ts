import type { DanmakuItem } from '../src'
import { describe, expect, it } from 'vitest'
import { DanmakuEngineCore, DanmakuLaneAllocator, DEFAULT_DANMAKU_CONFIG } from '../src'

const scroll = (id: string, time: number): DanmakuItem => ({
  id,
  time,
  text: id,
  mode: 'scroll',
  color: '#fff',
})

describe('danmaku collision regressions', () => {
  it('更新控制器遮挡区域不会遗忘仍在屏幕上的轨道占用', () => {
    let now = 0
    const engine = new DanmakuEngineCore({ now: () => now }, () => ({ width: 50, height: 27 }), {
      duration: 10,
      fontSize: 20,
      displayArea: 1,
      lookAhead: 0,
    })
    engine.resize(100, 54)
    engine.replaceItems([scroll('first', 0), scroll('second', 2)], 0)
    engine.play()
    expect(engine.tick()).toHaveLength(1)

    engine.setExclusionRect({ left: 0, right: 100, top: 27, bottom: 54 })
    engine.setExclusionRect({ left: 1, right: 99, top: 27, bottom: 54 })
    engine.setExclusionRect({ left: 0, right: 100, top: 27, bottom: 54 })
    now = 2
    expect(engine.tick()).toEqual([])
  })

  it('hover 暂停的弹幕持续占用轨道和活动容量', () => {
    let now = 0
    const engine = new DanmakuEngineCore({ now: () => now }, () => ({ width: 50, height: 27 }), {
      duration: 10,
      fontSize: 20,
      displayArea: 1,
      lookAhead: 0,
    })
    engine.resize(100, 27)
    engine.replaceItems([scroll('first', 0), scroll('second', 9)], 0)
    engine.play()
    expect(engine.tick()).toHaveLength(1)

    engine.pauseItem('first')
    now = 9
    expect(engine.tick()).toEqual([])
    expect(engine.activeCount).toBe(1)
  })

  it('顶部和底部弹幕不会取得相同的垂直位置', () => {
    const allocator = new DanmakuLaneAllocator({
      ...DEFAULT_DANMAKU_CONFIG,
      duration: 10,
      fontSize: 20,
      displayArea: 1,
    })
    allocator.resize({ width: 300, height: 54 })
    const top = { ...scroll('top', 0), mode: 'top' as const }
    const bottom = { ...scroll('bottom', 0), mode: 'bottom' as const }

    expect(allocator.allocate(top, { width: 80, height: 27 }, 0)?.y).toBe(0)
    expect(allocator.allocate({ ...top, id: 'top-2' }, { width: 80, height: 27 }, 0)?.y).toBe(27)
    expect(allocator.allocate(bottom, { width: 80, height: 27 }, 0)).toBeNull()
  })
})

describe('后方弹幕跟随暂停', () => {
  const setup = () => {
    let now = 0
    const engine = new DanmakuEngineCore({ now: () => now }, () => ({ width: 100, height: 27 }), {
      duration: 10,
      fontSize: 20,
      displayArea: 1,
    })
    engine.resize(900, 54)
    engine.replaceItems([scroll('a', 0), scroll('other', 0), scroll('b', 2), scroll('c', 4)])
    engine.play()
    for (now of [0, 2, 3.95]) engine.tick()
    return {
      engine,
      setTime: (t: number) => {
        now = t
      },
    }
  }

  it('只向后传播，保留未出场弹幕的剩余延迟和独立悬停', () => {
    const { engine, setTime } = setup()
    engine.pauseItem('b')
    setTime(6)
    expect(engine.getMotionSnapshot('a')?.elapsed).toBe(6)
    expect(engine.getMotionSnapshot('other')?.elapsed).toBe(6)
    expect(engine.getMotionSnapshot('c')?.state).toBe('paused')
    engine.pauseItem('a')
    engine.resumeItem('b')
    expect(engine.getMotionSnapshot('b')?.state).toBe('paused')
    setTime(7)
    engine.cancelItem('a')
    expect(engine.getMotionSnapshot('b')?.elapsed).toBeCloseTo(1.95)
    expect(engine.getMotionSnapshot('c')?.state).toBe('pending')
    setTime(8)
    expect(engine.getMotionSnapshot('c')?.elapsed).toBeCloseTo(0.95)
  })
  it('变速后冻结位置不变，释放前方关联不解除自己的悬停', () => {
    const { engine, setTime } = setup()
    engine.pauseItem('a')
    engine.pauseItem('b')
    const left = engine.getMotionSnapshot('b')?.left
    setTime(7)
    engine.updateConfig({ duration: 15 }, false)
    engine.resumeItem('a')
    expect(engine.getMotionSnapshot('b')?.left).toBeCloseTo(left!)
    expect(engine.getMotionSnapshot('c')?.state).toBe('paused')
    engine.resumeItem('b')
    expect(engine.getMotionSnapshot('c')?.state).toBe('pending')
  })
})

it('预排未来弹幕不能提前删除当前仍可悬停的条目', () => {
  let now = 0
  const engine = new DanmakuEngineCore({ now: () => now }, () => ({ width: 100, height: 27 }), {
    duration: 10,
    fontSize: 20,
    displayArea: 1,
  })
  engine.resize(900, 27)
  engine.replaceItems([scroll('a', 0), scroll('b', 10)])
  engine.play()
  engine.tick()
  now = 9.95
  expect(engine.tick()).toHaveLength(1)
  expect(engine.pauseItem('a')).toBe(true)
  expect(engine.getMotionSnapshot('b')?.state).toBe('paused')
})

it('跨轨跟随者被屏蔽时，只解除不再关联的后方弹幕', () => {
  let now = 0
  const engine = new DanmakuEngineCore(
    { now: () => now },
    (item) => ({ width: 100, height: item.id === 'bridge' ? 54 : 27 }),
    { duration: 10, fontSize: 20, displayArea: 1, lookAhead: 0 },
  )
  engine.resize(900, 54)
  engine.replaceItems([scroll('a', 0), scroll('bridge', 2), scroll('b', 4), scroll('c', 4)])
  engine.play()
  for (now of [0, 2, 4]) engine.tick()
  expect(engine.getMotionSnapshot('c')?.top).toBe(27)
  engine.pauseItem('a')
  expect(engine.isPaused('c')).toBe(true)
  now = 6
  engine.cancelItem('bridge')
  expect(engine.isPaused('b')).toBe(true)
  expect(engine.isPaused('c')).toBe(false)
  expect(engine.getMotionSnapshot('c', 7)?.elapsed).toBe(1)
})

it('动画结束只释放一次，时间线结束后 seek 能重新启动', () => {
  const engine = new DanmakuEngineCore({ now: () => 0 }, () => ({ width: 50, height: 27 }), {
    duration: 10,
  })
  engine.resize(500, 200)
  engine.replaceItems([scroll('a', 0)])
  engine.play()
  engine.tick()
  expect(engine.completeItem('a')).toBe(true)
  expect(engine.completeItem('a')).toBe(false)
  expect(engine.hasPending).toBe(false)
  engine.seek(0)
  expect(engine.hasPending).toBe(true)
})

it('预排既保留当前节点，也让同批候选使用即将释放的名额', () => {
  let now = 0
  const engine = new DanmakuEngineCore({ now: () => now }, () => ({ width: 100, height: 27 }), {
    duration: 10,
    fontSize: 20,
    displayArea: 1,
    maxOnScreen: 2,
  })
  engine.resize(900, 54)
  engine.replaceItems([scroll('a', 0), scroll('b', 10), scroll('c', 10)])
  engine.play()
  engine.tick()
  now = 9.95
  expect(engine.tick().map((p) => p.item.id)).toEqual(['b', 'c'])
  expect(engine.getMotionSnapshot('a')?.state).toBe('running')
  expect(engine.getDiagnostics()).toEqual({ active: 2, peakActive: 2, dropped: 0 })
  engine.collectCandidates(10)
  expect(engine.getMotionSnapshot('a')).toBeNull()
  expect(engine.activeCount).toBe(2)
})
