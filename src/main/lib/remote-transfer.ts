import type { RemoteRangeSource } from '@marchen-dev/shared/media/remote'

/** 精确统计最近 1000ms 的响应体字节。每毫秒合并同一时刻到达的块。 */
export class RemoteTransferMeter {
  private received = 0
  private recent = 0
  private samples = new Map<number, number>()
  private lastAt = -Infinity
  private smoothed = 0
  constructor(private now = () => performance.now()) {}

  private expire(now: number) {
    for (const [time, bytes] of this.samples) {
      if (time > now - 1000) break
      this.recent -= bytes
      this.samples.delete(time)
    }
    if (!this.recent) {
      this.smoothed = 0
      this.lastAt = -Infinity
    }
  }

  add(bytes: number) {
    if (!bytes) return
    const now = Math.floor(this.now())
    this.expire(now)
    this.received += bytes
    this.recent += bytes
    this.samples.set(now, (this.samples.get(now) ?? 0) + bytes)
  }

  snapshot() {
    const now = Math.floor(this.now())
    this.expire(now)
    // 使用实际采样间隔平滑，多个 UI 同时查询不会重复加权。无流量时立即归零。
    if (this.recent) {
      const weight = 1 - Math.exp(-(now - this.lastAt) / 400)
      this.smoothed += weight * (this.recent - this.smoothed)
      this.lastAt = now
    }
    return { received: this.received, speed: Math.round(this.smoothed) }
  }
}

/** 包装在前缀缓存之前，缓存命中不计入网络流量，保留流的反压和取消。 */
export function trackRemoteTransfer(
  source: RemoteRangeSource,
  meter: RemoteTransferMeter,
): RemoteRangeSource {
  return {
    ...source,
    stream: async (...args) => {
      const reader = (await source.stream(...args)).getReader()
      return new ReadableStream<Uint8Array<ArrayBuffer>>(
        {
          async pull(controller) {
            try {
              const chunk = await reader.read()
              if (chunk.done) {
                reader.releaseLock()
                controller.close()
                return
              }
              meter.add(chunk.value.byteLength)
              controller.enqueue(chunk.value)
            } catch (error) {
              controller.error(error)
              await reader.cancel().catch(() => {})
              reader.releaseLock()
            }
          },
          async cancel(reason) {
            try {
              await reader.cancel(reason)
            } finally {
              reader.releaseLock()
            }
          },
        },
        { highWaterMark: 0 },
      )
    },
  }
}
