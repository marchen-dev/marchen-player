/** 悬停或保存对话框结束后，卡片至少再停留的毫秒数 */
export const SCREENSHOT_CARD_MIN_REMAINING_MS = 3_000

/** 暂停计时的原因：悬停卡片、保存对话框、预览弹窗 */
type Hold = 'hover' | 'dialog' | 'preview'

/**
 * 预览卡片的自动关闭计时。
 *
 * - 显示后按停留时间倒计时，到点调用 onExpire；duration 为 null 表示不自动关闭。
 * - 悬停、保存对话框、预览弹窗期间暂停；全部解除后继续，剩余时间不少于 3 秒，
 *   避免鼠标刚移开卡片就消失。
 * - 切到其他应用不影响计时（不监听页面可见性）。
 */
export class ScreenshotCardTimer {
  private remaining: number
  private startedAt = 0
  private handle: ReturnType<typeof setTimeout> | null = null
  private readonly holds = new Set<Hold>()
  private disposed = false

  constructor(
    private readonly duration: number | null,
    private readonly onExpire: () => void,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.remaining = duration ?? Number.POSITIVE_INFINITY
    this.run()
  }

  hold(reason: Hold) {
    if (this.disposed || this.holds.has(reason)) return
    this.holds.add(reason)
    if (this.holds.size === 1) this.stop()
  }

  release(reason: Hold) {
    if (this.disposed || !this.holds.delete(reason) || this.holds.size) return
    this.remaining = Math.max(this.remaining, SCREENSHOT_CARD_MIN_REMAINING_MS)
    this.run()
  }

  dispose() {
    this.disposed = true
    this.clear()
  }

  private run() {
    if (this.duration === null || this.disposed) return
    this.startedAt = this.now()
    this.handle = setTimeout(() => {
      this.handle = null
      if (!this.disposed) this.onExpire()
    }, this.remaining)
  }

  private stop() {
    if (this.handle === null) return
    this.remaining = Math.max(0, this.remaining - (this.now() - this.startedAt))
    this.clear()
  }

  private clear() {
    if (this.handle !== null) clearTimeout(this.handle)
    this.handle = null
  }
}
