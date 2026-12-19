/** 只保存最近的时间戳，不持有 VideoFrame。浏览器可能回报源 PTS 或生成流时间戳。 */
export class DisplayTiming {
  private readonly pending = new Map<number, number>()
  private displayed?: { pts: number; at: number }

  reset() {
    this.pending.clear()
    this.displayed = undefined
  }

  submit(timestamp: number, sourceTime: number) {
    this.pending.set(timestamp, sourceTime)
    // 浏览器合并或丢掉的帧没有回调，不能一直等。
    if (this.pending.size > 12) this.pending.delete(this.pending.keys().next().value!)
  }

  observe(timestamp: number, expectedDisplayTime: number) {
    let sourceTime = this.pending.get(timestamp)
    if (sourceTime === undefined) {
      for (const pts of this.pending.values()) {
        if (pts === timestamp) {
          sourceTime = pts
          break
        }
      }
    }
    if (sourceTime === undefined || !Number.isFinite(expectedDisplayTime)) return
    this.displayed = { pts: sourceTime / 1e6, at: expectedDisplayTime }
  }

  /** 将媒体时间差换成实际毫秒，正值表示画面领先。只在时钟连续推进时使用。 */
  offsetMs(audioTime: number, rate: number, now: number) {
    const frame = this.displayed
    if (!frame || now - frame.at > 250 || rate <= 0) return undefined
    return ((frame.pts - audioTime) * 1000) / rate + (now - frame.at)
  }
}

/** 取帧包括排队、解封装、解码和 Worker 通信，不等于解码器的纯 CPU 时间。 */
export class FrameWaitWindow {
  private readonly values = new Float64Array(120)
  private count = 0

  reset() {
    this.count = 0
  }

  add(ms: number) {
    if (Number.isFinite(ms) && ms >= 0) this.values[this.count++ % this.values.length] = ms
  }

  p95() {
    if (this.count < 20) return undefined
    const sorted = this.values.slice(0, Math.min(this.count, this.values.length)).sort()
    return sorted[Math.ceil(sorted.length * 0.95) - 1]
  }
}
