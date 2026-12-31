export const playerToastPolicy = {
  error: { priority: 0, duration: 3500 },
  action: { priority: 1, duration: 5000 },
  info: { priority: 2, duration: 2500 },
  success: { priority: 3, duration: 1800 },
  guide: { priority: 4, duration: 8000 },
}
export interface PlayerNotice {
  key: string
  kind: keyof typeof playerToastPolicy
  title?: string
  message: string
  duration?: number
  actions?: readonly { label: string; run: () => void }[]
  onShown?: () => void
  /** 仅点击关闭按钮时调用，超时、Esc 和业务操作不触发。 */
  onCloseClick?: () => void
}
export interface ActiveNotice extends PlayerNotice {
  id: number
  remaining: number
  expires: number
}

/** 只计算正在展示的时间。等待过久的操作不再补弹。 */
export class PlayerToastQueue {
  private current: ActiveNotice | null = null
  private waiting: ActiveNotice[] = []
  private serial = 0
  private started = 0
  private timer?: ReturnType<typeof setTimeout>
  private locks = new Set<'pointer' | 'focus'>()
  constructor(private publish: (item: ActiveNotice | null) => void) {}

  push(notice: PlayerNotice) {
    const duration = notice.duration ?? playerToastPolicy[notice.kind].duration
    const item = {
      ...notice,
      id: ++this.serial,
      remaining: duration,
      expires: performance.now() + duration * 2,
    }
    this.waiting = this.waiting.filter((entry) => entry.key !== item.key)
    if (this.current?.key === item.key) {
      // 同类提示刷新文案和计时，保留当前指针或键盘焦点。
      this.show({ ...item, id: this.current.id })
      return
    }
    this.waiting.push(item)
    this.schedule()
  }

  remove(key: string) {
    this.waiting = this.waiting.filter((item) => item.key !== key)
    if (this.current?.key === key) this.dismiss(this.current.id)
  }

  closeByButton(id: number) {
    if (this.current?.id !== id) return
    const { onCloseClick } = this.current
    this.dismiss(id)
    onCloseClick?.()
  }

  dismiss(id: number) {
    if (this.current?.id !== id) return
    this.locks.clear()
    this.current = null
    this.schedule()
  }

  hold(id: number, reason: 'pointer' | 'focus', held: boolean) {
    if (this.current?.id !== id || this.locks.has(reason) === held) return
    if (held) {
      if (!this.locks.size) this.stopClock()
      this.locks.add(reason)
    } else {
      this.locks.delete(reason)
      if (!this.locks.size) {
        this.schedule()
        if (this.current?.id === id) this.startClock()
      }
    }
  }

  clear() {
    this.waiting = []
    this.locks.clear()
    this.show(null)
  }

  private schedule() {
    const now = performance.now()
    this.waiting = this.waiting.filter((item) => item.expires > now)
    this.waiting.sort(
      (a, b) => playerToastPolicy[a.kind].priority - playerToastPolicy[b.kind].priority,
    )
    const next = this.waiting[0]
    if (!this.current) this.show(this.waiting.shift() ?? null)
    else if (
      next &&
      !this.locks.size &&
      playerToastPolicy[next.kind].priority < playerToastPolicy[this.current.kind].priority
    ) {
      this.stopClock()
      this.waiting.shift()
      if (this.current.kind !== 'success' && this.current.remaining > 0) {
        this.current.expires =
          now + (this.current.duration ?? playerToastPolicy[this.current.kind].duration) * 2
        this.waiting.unshift(this.current)
      }
      this.show(next)
    }
    this.waiting.splice(3)
  }

  private stopClock() {
    clearTimeout(this.timer)
    if (this.current && this.timer !== undefined)
      this.current.remaining -= performance.now() - this.started
    this.timer = undefined
  }
  private startClock() {
    const item = this.current
    if (!item || this.locks.size) return
    this.started = performance.now()
    this.timer = setTimeout(() => this.dismiss(item.id), Math.max(0, item.remaining))
  }
  private show(item: ActiveNotice | null) {
    clearTimeout(this.timer)
    this.timer = undefined
    this.current = item
    this.startClock()
    this.publish(item)
  }
}
