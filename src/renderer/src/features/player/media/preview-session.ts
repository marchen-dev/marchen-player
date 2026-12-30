import type { MediaView } from '@marchen-dev/player'
import type { FrameRequest } from './frame-tools'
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

  request = (time: number, signal: AbortSignal) =>
    mediaFrameQueue.request(
      'player-preview',
      { source: this.source, time, rotation: this.rotation, maxWidth: 240, signal },
      1,
      (request) => this.capture(request),
      true,
    )

  close = () => {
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
      if (this.connection) this.close()
      return thumbnail(view, request, 'keyframe')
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
        if (this.connection === connection) this.close()
      }, 500)
    }
    signal.addEventListener('abort', interrupt, { once: true })
    try {
      const media = await connection
      signal.throwIfAborted()
      return await thumbnail(media, request, 'keyframe')
    } catch (error) {
      if (!signal.aborted && connection === this.connection) this.close()
      throw error
    } finally {
      clearTimeout(timeout)
      signal.removeEventListener('abort', interrupt)
      if (connection === this.connection) this.idle = setTimeout(this.close, 30000)
    }
  }
}
