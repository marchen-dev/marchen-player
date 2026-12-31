import type { RemoteRangeSource } from '@marchen-dev/shared/media/remote'
import { createHash } from 'node:crypto'
import { REMOTE_LIMITS } from '@marchen-dev/shared/media/remote'

export const REMOTE_PREFIX_SIZE = 16 * 1024 * 1024

/** 预算包含正在填充的前缀；不足时降级读取，不驱逐正在播放的来源。 */
export class RemotePrefixBudget {
  private used = 0
  constructor(private readonly limit = 64 * 1024 * 1024) {}
  reserve(size: number): (() => void) | undefined {
    if (this.used + size > this.limit) return
    this.used += size
    let released = false
    return () => {
      if (released) return
      released = true
      this.used -= size
    }
  }
}

const sharedBudget = new RemotePrefixBudget()

// 只共享同一租约的识别前缀。远距离跳转（含片尾索引）直接走独立 Range。
const READ_AHEAD = 256 * 1024

interface Prefix {
  bytes: Uint8Array<ArrayBuffer>
  written: number
  complete: boolean
  background: boolean
  release: () => void
}

export interface CachedRemoteSource extends RemoteRangeSource {
  fingerprint: () => Promise<string | undefined>
}

export function cacheRemotePrefix(
  source: RemoteRangeSource,
  lease: AbortSignal,
  budget = sharedBudget,
): CachedRemoteSource {
  const closed = new AbortController()
  const lifetime = AbortSignal.any([lease, closed.signal])
  const length = Math.min(source.size, REMOTE_PREFIX_SIZE)
  let prefix: Prefix | undefined
  // 独立播放请求正在建立连接时，纯后台预读让出带宽。播放也需要片头数据时立即恢复。
  let foregroundOpening = 0
  let resumeFill: (() => void) | undefined
  const waiters = new Set<() => void>()
  function wake() {
    for (const resume of waiters) resume()
  }
  function wait(signal: AbortSignal) {
    return new Promise<void>((resolve) => {
      const resume = () => {
        waiters.delete(resume)
        signal.removeEventListener('abort', resume)
        resolve()
      }
      waiters.add(resume)
      resumeFill?.()
      signal.addEventListener('abort', resume, { once: true })
    })
  }
  function clear() {
    prefix?.release()
    prefix = undefined
    wake()
  }
  lifetime.addEventListener('abort', clear, { once: true })

  const stream = async (start: number, end: number, caller?: AbortSignal, background = false) => {
    const signal = caller ? AbortSignal.any([lifetime, caller]) : lifetime
    signal.throwIfAborted()
    if (
      prefix &&
      start < length &&
      (prefix.complete || (prefix.background && start <= prefix.written + READ_AHEAD))
    ) {
      // 读取器只等待自己需要的字节，取消此消费者不会中止填充。
      const consumer = new AbortController()
      const reading = AbortSignal.any([signal, consumer.signal])
      let offset = start
      let reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>> | undefined
      return new ReadableStream<Uint8Array<ArrayBuffer>>(
        {
          async pull(output) {
            try {
              reading.throwIfAborted()
              while (offset < Math.min(length, end)) {
                if (reader || !prefix) break
                // 最后一字节必须等上游确认 EOF，避免把超长响应误认为有效前缀。
                const available = prefix.complete ? length : Math.min(prefix.written, length - 1)
                if (offset < available) {
                  const next = Math.min(offset + 64 * 1024, available, end)
                  output.enqueue(prefix.bytes.slice(offset, next))
                  offset = next
                  return
                }
                await wait(reading)
                reading.throwIfAborted()
              }
              if (offset === end) {
                output.close()
                return
              }
              // 正常跨界或指纹任务失败时，从尚未返回的位置接续原始流。
              reader ??= (await source.stream(offset, end, reading)).getReader()
              const chunk = await reader.read()
              if (chunk.done) {
                reader.releaseLock()
                reader = undefined
                output.close()
              } else output.enqueue(chunk.value)
            } catch (error) {
              await reader?.cancel().catch(() => {})
              output.error(error)
            }
          },
          async cancel() {
            consumer.abort()
            await reader?.cancel().catch(() => {})
          },
        },
        { highWaterMark: 0 },
      )
    }
    const reservation =
      start === 0 && end === length && !prefix ? budget.reserve(length) : undefined
    if (!reservation) {
      // 不能共享时让出网络额度给播放，不并发拉取第二份前缀。
      if (background) throw new Error('没有可用的识别前缀预算')
      if (!prefix?.background || prefix.complete) return source.stream(start, end, signal)
      foregroundOpening++
      try {
        return await source.stream(start, end, signal)
      } finally {
        foregroundOpening--
        resumeFill?.()
      }
    }
    const slot: Prefix = {
      bytes: new Uint8Array(length),
      written: 0,
      complete: false,
      background,
      release: reservation,
    }
    prefix = slot
    const discard = () => {
      signal.removeEventListener('abort', discard)
      if (prefix === slot) clear()
    }
    signal.addEventListener('abort', discard, { once: true })
    let reader: ReadableStreamDefaultReader<Uint8Array<ArrayBuffer>>
    try {
      reader = (await source.stream(start, end, signal)).getReader()
    } catch (error) {
      discard()
      throw error
    }
    return new ReadableStream<Uint8Array<ArrayBuffer>>(
      {
        async pull(output) {
          try {
            signal.throwIfAborted()
            const chunk = await reader.read()
            signal.throwIfAborted()
            if (chunk.done) {
              if (slot.written !== length) throw new Error('媒体前缀读取不完整')
              slot.complete = true
              signal.removeEventListener('abort', discard)
              reader.releaseLock()
              output.close()
            } else {
              slot.bytes.set(chunk.value, slot.written)
              slot.written += chunk.value.byteLength
              output.enqueue(chunk.value)
            }
            wake()
          } catch (error) {
            discard()
            await reader.cancel().catch(() => {})
            output.error(error)
          }
        },
        async cancel() {
          discard()
          await reader.cancel().catch(() => {})
        },
      },
      { highWaterMark: 0 },
    )
  }

  // 同一租约只启动一次。主进程随到随算，避免再给渲染线程复制并同步哈希 16 MiB。
  let task: Promise<string | undefined> | undefined
  async function fingerprint() {
    const signal = AbortSignal.any([
      lifetime,
      AbortSignal.timeout(REMOTE_LIMITS.fingerprintTimeout),
    ])
    const reader = (await stream(0, length, signal, true)).getReader()
    try {
      const hash = createHash('md5')
      for (;;) {
        signal.throwIfAborted()
        if (foregroundOpening > 0 && !waiters.size) {
          await new Promise<void>((resolve) => {
            const resume = () => {
              signal.removeEventListener('abort', resume)
              resumeFill = undefined
              resolve()
            }
            resumeFill = resume
            signal.addEventListener('abort', resume, { once: true })
          })
          signal.throwIfAborted()
        }
        const chunk = await reader.read()
        signal.throwIfAborted()
        if (chunk.done) return hash.digest('hex')
        hash.update(chunk.value)
      }
    } finally {
      await reader.cancel().catch(() => {})
      reader.releaseLock()
    }
  }
  return {
    ...source,
    stream,
    fingerprint: () => (task ??= fingerprint().catch(() => undefined)),
    close: () => {
      closed.abort()
      source.close()
    },
  }
}
