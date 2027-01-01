import type { MediaView } from '@marchen-dev/player'
import type { FrameRequest } from './frame-tools'
import { isStreamedKind } from '@marchen-dev/shared/media'
import { mediaFrameQueue } from './frame-queue'
import { openFrameSource, thumbnail } from './frame-tools'

/** 单次悬停取消不关闭已就绪的媒体，切源与空闲回收才归还租约。 */
export class PreviewSession {
  private connection?: ReturnType<typeof openFrameSource>
  private lifetime?: AbortController
  private idle?: ReturnType<typeof setTimeout>
  constructor(
    private source: FrameRequest['source'],
    private rotation: FrameRequest['rotation'],
    private currentMedia?: () => MediaView | null,
  ) {}

  private lastStart = -Infinity
  private scheduled?: AbortController
  private decoding?: AbortController

  request = async (time: number, signal: AbortSignal, buffered = false) => {
    signal.throwIfAborted()
    this.scheduled?.abort()
    const scheduled = (this.scheduled = new AbortController())
    const request = {
      source: this.source,
      time,
      rotation: this.rotation,
      maxWidth: 240,
      signal: AbortSignal.any([scheduled.signal, signal]),
    }
    // 缓存命中直接返回。未缓存的远程位置等指针停稳，避免扫过进度条就发起 Range。
    if (!mediaFrameQueue.hasPreview(request)) {
      const remote = isStreamedKind(this.source)
      const delay =
        remote && !buffered ? 100 : this.lastStart + (remote ? 67 : 34) - performance.now()
      if (delay > 0) await waitForPreview(delay, request.signal)
      request.signal.throwIfAborted()
    }
    return mediaFrameQueue.request(
      'player-preview',
      request,
      1,
      (frame) => this.capture(frame),
      true,
    )
  }

  close = () => {
    this.scheduled?.abort()
    this.decoding?.abort()
    this.closeConnection()
  }

  private closeConnection() {
    clearTimeout(this.idle)
    this.lifetime?.abort()
    void this.connection?.then(
      (media) => media.close(),
      () => {},
    )
    this.connection = undefined
  }
  private async capture(request: FrameRequest) {
    clearTimeout(this.idle)
    // 当前媒体自带独立预览 Worker。仅在没有播放会话时单独申请租约。
    const view = this.currentMedia?.()
    if (view) {
      if (this.connection) this.closeConnection()
      this.lastStart = performance.now()
      // 队列立即淘汰旧结果，但给已开始的解码留一点时间收尾，避免每次移动都销毁 Worker。
      // 慢请求到期强制中断，最新目标最多等待这一段时间。
      const decoding = (this.decoding = new AbortController())
      let timer: ReturnType<typeof setTimeout> | undefined
      const retire = () => {
        timer = setTimeout(() => decoding.abort(), 150)
      }
      request.signal!.addEventListener('abort', retire, { once: true })
      try {
        return await thumbnail(view, { ...request, signal: decoding.signal }, 'keyframe')
      } finally {
        clearTimeout(timer)
        request.signal!.removeEventListener('abort', retire)
        this.decoding = undefined
      }
    }
    if (!this.connection) {
      this.lifetime = new AbortController()
      this.connection = openFrameSource(this.source, this.lifetime.signal)
    }
    const connection = this.connection
    const signal = request.signal!
    let timeout: ReturnType<typeof setTimeout> | undefined
    const interrupt = () => {
      timeout = setTimeout(() => {
        if (this.connection === connection) this.closeConnection()
      }, 500)
    }
    signal.addEventListener('abort', interrupt, { once: true })
    try {
      const media = await connection
      signal.throwIfAborted()
      return await thumbnail(media, request, 'keyframe')
    } catch (error) {
      if (!signal.aborted && connection === this.connection) this.closeConnection()
      throw error
    } finally {
      clearTimeout(timeout)
      signal.removeEventListener('abort', interrupt)
      if (connection === this.connection)
        this.idle = setTimeout(() => this.closeConnection(), 30000)
    }
  }
}

function waitForPreview(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
