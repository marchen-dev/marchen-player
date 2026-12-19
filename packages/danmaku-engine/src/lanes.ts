import type {
  DanmakuConfig,
  DanmakuItem,
  DanmakuLayout,
  DanmakuMetrics,
  DanmakuMotionSnapshot,
  DanmakuRect,
} from './types'

interface ActiveDanmaku extends LaneAllocation {
  item: DanmakuItem
  metrics: DanmakuMetrics
  enteredAt: number
  duration: number
  pausedAt: number | null
  pausedDuration: number
  hovered: boolean
  speed: number
}

export interface LaneAllocation {
  lane: number
  laneSpan: number
  y: number
}

/** 统一维护运动状态，滚动与固定弹幕分别检查轨道占用。 */
export class DanmakuLaneAllocator {
  private layout: DanmakuLayout = { width: 0, height: 0 }
  private active = new Map<string, ActiveDanmaku>()

  private readonly scrolling = new Set<ActiveDanmaku>()
  private readonly fixed = new Set<ActiveDanmaku>()
  // 预排到未来时，届时已离场的记录只让出配额，当前仍能悬停、截图和回收。
  private readonly leaving = new Set<string>()
  private nextExit = Infinity
  private laneHeight = 1
  private laneCount = 0

  constructor(private config: DanmakuConfig) {}

  /** 跳转重建时按当前字号重新排布。 */
  forkEmpty(config: DanmakuConfig): DanmakuLaneAllocator {
    const allocator = new DanmakuLaneAllocator(config)
    allocator.resize(this.layout)
    return allocator
  }

  updateConfig(config: DanmakuConfig, reset = true): void {
    this.config = config
    this.updateLanes()
    if (reset) this.reset()
  }

  /** 保留每条活动弹幕的归一化进度，将后续运动平滑切换到新的持续时间。 */
  rebaseDuration(duration: number, at: number): void {
    if (!Number.isFinite(duration) || duration <= 0) return
    for (const record of this.active.values()) {
      record.speed = (this.layout.width + record.metrics.width) / duration
      if (this.elapsedTime(record, at) < 0) {
        record.duration = duration
        continue
      }
      const effectiveAt = record.pausedAt ?? at
      const progress = clamp(this.getElapsed(record, at) / record.duration, 0, 1)
      record.duration = duration
      record.enteredAt = effectiveAt - progress * duration - record.pausedDuration
    }
    this.refreshExits(at)
  }

  resize(layout: DanmakuLayout): void {
    this.layout = layout
    this.updateLanes()
    this.reset()
  }

  updateExclusionRect(rect: DanmakuRect | null): boolean {
    const previous = this.layout.exclusionRect ?? null
    if (sameRect(previous, rect)) return false
    this.layout = { ...this.layout, exclusionRect: rect }
    return true
  }

  reset(): void {
    this.active.clear()
    this.scrolling.clear()
    this.fixed.clear()
    this.leaving.clear()
    this.nextExit = Infinity
  }

  allocate(item: DanmakuItem, metrics: DanmakuMetrics, at: number): LaneAllocation | null {
    this.prune(at)
    return this.place(item, metrics, at)
  }

  /** 批量调度已按当前媒体时间清理。预排只预测未来占用，不提前回收仍可交互的记录。 */
  place(item: DanmakuItem, metrics: DanmakuMetrics, at: number): LaneAllocation | null {
    if (at >= this.nextExit) this.refreshExits(at)
    if (this.laneCount === 0 || this.active.has(item.id)) return null

    const safeMetrics = normalizeMetrics(metrics, this.laneHeight)
    const laneSpan = Math.max(1, Math.ceil(safeMetrics.height / this.laneHeight))
    if (laneSpan > this.laneCount) return null

    const last = this.laneCount - laneSpan
    const bottom = item.mode === 'bottom'
    for (let lane = bottom ? last : 0; lane >= 0 && lane <= last; lane += bottom ? -1 : 1) {
      const allocation = { lane, laneSpan, y: lane * this.laneHeight }
      if (!this.isAllocationSafe(item, safeMetrics, allocation, at)) continue
      const record: ActiveDanmaku = {
        item,
        metrics: safeMetrics,
        ...allocation,
        enteredAt: at,
        duration: this.config.duration,
        pausedAt: null,
        pausedDuration: 0,
        hovered: false,
        speed: (this.layout.width + safeMetrics.width) / this.config.duration,
      }
      this.active.set(item.id, record)
      this.nextExit = Math.min(this.nextExit, at + record.duration)
      const group = item.mode === 'scroll' ? this.scrolling : this.fixed
      group.add(record)
      return allocation
    }
    return null
  }

  pause(id: string, at: number): boolean {
    const record = this.active.get(id)
    if (!record || record.hovered) return false
    record.hovered = true
    this.syncPauses(at)
    return true
  }

  resume(id: string, at: number): boolean {
    const record = this.active.get(id)
    if (!record?.hovered) return false
    record.hovered = false
    this.syncPauses(at)
    return true
  }

  /** 同类同高度的滚动弹幕不会超车，插入顺序即前后顺序。悬停变化时重新传播，
   * 跨轨条目也能把暂停传给后一排，不需要长期维护互相引用的依赖表。 */
  private syncPauses(at: number) {
    const paused: ActiveDanmaku[] = []
    for (const record of this.active.values()) {
      const scroll = record.item.mode === 'scroll'
      const blocked =
        record.hovered ||
        paused.some(
          (front) =>
            (front.item.mode === 'scroll') === scroll &&
            record.y < front.y + front.metrics.height &&
            record.y + record.metrics.height > front.y,
        )
      if (blocked) {
        record.pausedAt ??= at
        // 固定弹幕仅可能与预排、尚未淡入的下一条共享位置。
        paused.push(record)
      } else if (record.pausedAt !== null) {
        record.pausedDuration += Math.max(0, at - record.pausedAt)
        record.pausedAt = null
      }
    }
    this.refreshExits(at)
  }

  /** 仅跨过最近离场点或运动状态改变时重算，密集同时间候选复用结果。 */
  private refreshExits(at: number) {
    this.leaving.clear()
    this.nextExit = Infinity
    for (const record of this.active.values()) {
      if (record.pausedAt !== null) continue
      if (this.elapsedTime(record, at) >= record.duration) this.leaving.add(record.item.id)
      else
        this.nextExit = Math.min(
          this.nextExit,
          record.enteredAt + record.pausedDuration + record.duration,
        )
    }
  }

  complete(id: string, at?: number): boolean {
    const record = this.active.get(id)
    if (!record) return false
    this.active.delete(id)
    this.leaving.delete(id)
    this.scrolling.delete(record)
    this.fixed.delete(record)
    if (record.pausedAt !== null) this.syncPauses(at ?? record.pausedAt)
    return true
  }

  prune(at: number): string[] {
    const completed: string[] = []
    for (const record of this.active.values()) {
      if (record.pausedAt !== null || this.getElapsed(record, at) < record.duration) continue
      this.complete(record.item.id, at)
      completed.push(record.item.id)
    }
    return completed
  }

  getMotionSnapshot(id: string, at: number): DanmakuMotionSnapshot | null {
    const record = this.active.get(id)
    if (!record) return null
    const elapsed = this.getElapsed(record, at)
    const horizontal = this.getHorizontalRect(record, elapsed)
    return {
      id,
      mode: record.item.mode,
      state:
        record.pausedAt !== null
          ? 'paused'
          : this.elapsedTime(record, at) < 0
            ? 'pending'
            : 'running',
      lane: record.lane,
      laneSpan: record.laneSpan,
      elapsed,
      ...horizontal,
      top: record.y,
      bottom: record.y + record.metrics.height,
    }
  }

  get activeCount() {
    return this.active.size - this.leaving.size
  }

  private isAllocationSafe(
    item: DanmakuItem,
    metrics: DanmakuMetrics,
    allocation: LaneAllocation,
    at: number,
  ): boolean {
    const top = allocation.y
    const bottom = top + metrics.height
    if (intersectsVertical(top, bottom, this.layout.exclusionRect)) return false

    const group = item.mode === 'scroll' ? this.scrolling : this.fixed
    for (const existing of group) {
      // 两类弹幕允许同排穿过；固定弹幕之间仍互斥，滚动弹幕之间仍防追尾。
      // 调整字号后，新旧轨道的编号不再可比。按出场时的实际纵向范围判断是否需要防碰撞。
      if (bottom <= existing.y || top >= existing.y + existing.metrics.height) continue
      if (existing.pausedAt === null && this.elapsedTime(existing, at) >= existing.duration)
        continue
      if (item.mode !== 'scroll') return false
      if (!this.isScrollSafe(existing, metrics, at)) return false
    }
    return true
  }

  private isScrollSafe(previous: ActiveDanmaku, next: DanmakuMetrics, at: number): boolean {
    if (previous.pausedAt !== null) return false
    const elapsed = this.getElapsed(previous, at)
    const previousSpeed = previous.speed
    const previousRight = this.layout.width + previous.metrics.width - previousSpeed * elapsed
    if (previousRight <= 0) return true

    const initialGap = this.layout.width - previousRight
    if (initialGap + COLLISION_EPSILON < this.config.laneGap) return false

    const nextSpeed = (this.layout.width + next.width) / this.config.duration
    if (nextSpeed <= previousSpeed) return true

    const timeUntilMinimumGap = (initialGap - this.config.laneGap) / (nextSpeed - previousSpeed)
    const previousRemaining = previousRight / previousSpeed
    return timeUntilMinimumGap + COLLISION_EPSILON >= previousRemaining
  }

  private getHorizontalRect(record: ActiveDanmaku, elapsed: number) {
    if (record.item.mode !== 'scroll') {
      const left = Math.max(0, (this.layout.width - record.metrics.width) / 2)
      return { left, right: left + record.metrics.width }
    }
    const speed = record.speed
    const left = this.layout.width - speed * elapsed
    return { left, right: left + record.metrics.width }
  }

  private getElapsed(record: ActiveDanmaku, at: number) {
    return Math.max(0, this.elapsedTime(record, at))
  }

  private elapsedTime(record: ActiveDanmaku, at: number) {
    return (record.pausedAt ?? at) - record.enteredAt - record.pausedDuration
  }

  isPaused(id: string) {
    return this.active.get(id)?.pausedAt != null
  }

  private updateLanes() {
    // 向上对齐到 1/64 CSS 像素，避免布局取整让单行文字多占一轨。
    this.laneHeight = Math.max(1, Math.ceil(this.config.fontSize * 1.35 * 64) / 64)
    const area = clamp(this.config.displayArea, 0, 1)
    const height =
      area > 0
        ? Math.min(this.layout.height, Math.max(this.layout.height * area, this.laneHeight))
        : 0
    this.laneCount = Math.floor(height / this.laneHeight)
  }
}

const COLLISION_EPSILON = 0.001

const normalizeMetrics = (metrics: DanmakuMetrics, fallbackHeight: number): DanmakuMetrics => ({
  width: Math.max(1, Number.isFinite(metrics.width) ? metrics.width : 1),
  height: Math.max(1, Number.isFinite(metrics.height) ? metrics.height : fallbackHeight),
})

const intersectsVertical = (top: number, bottom: number, rect?: DanmakuRect | null) =>
  Boolean(rect && top < rect.bottom && bottom > rect.top)

const sameRect = (left: DanmakuRect | null, right: DanmakuRect | null) =>
  left === right ||
  Boolean(
    left &&
    right &&
    left.left === right.left &&
    left.top === right.top &&
    left.right === right.right &&
    left.bottom === right.bottom,
  )

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(Math.max(value, minimum), maximum)
