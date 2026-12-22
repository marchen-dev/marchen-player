import type { FrameRequest } from '../frame-tools'
import { openPlaybackResource } from '../../player-runtime/platform/media-resource'
import { CompatDecoderClient } from '../compat/client'
import { mediaFrameQueue } from '../frame-queue'
import { renderThumbnail } from '../frame-tools'
import { HdrFrameLayoutError } from './frame-renderer'

async function open(source: FrameRequest['source'], signal: AbortSignal, forceSoftware: boolean) {
  const resource = await openPlaybackResource(source, signal)
  signal.throwIfAborted()
  const client = new CompatDecoderClient()
  const descriptor = resource.compat()
  const close = () => {
    client.close()
    descriptor.release()
    resource.close()
  }
  signal.addEventListener('abort', close, { once: true })

  const ready = await client.request({
    type: 'open',
    source: descriptor.source,
    assetBase: descriptor.assetBase,
    videoOnly: true,
    forceSoftware,
  })
  if (ready.type !== 'ready') throw new Error('预览初始化失败')
  return { client, ready }
}

/** 与单个视频及旋转角绑定。取消一次 hover 不撤销共享的文件租约。 */
export class PreviewSession {
  private lifetime?: AbortController
  private connection?: ReturnType<typeof open>
  private idle?: ReturnType<typeof setTimeout>
  private last?: { time: number; url: string }
  private software = false

  constructor(
    private source: FrameRequest['source'],
    private rotation: FrameRequest['rotation'],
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
    this.connection = undefined
    this.last = undefined
  }

  private async capture(request: FrameRequest): Promise<string> {
    clearTimeout(this.idle)

    if (!this.connection) {
      this.lifetime = new AbortController()
      this.connection = open(this.source, this.lifetime.signal, this.software)
    }
    const connection = this.connection
    const signal = request.signal!
    // 短请求留给队列自然收尾，避免每次移动都重建 Worker。
    // 已过时的长 GOP 回退取帧或远程读取不能一直挡住新目标。
    let keyframe = true
    let stalled: ReturnType<typeof setTimeout> | undefined
    const interrupt = () => {
      stalled = setTimeout(
        () => {
          if (this.connection === connection) this.close()
        },
        keyframe ? 500 : 60,
      )
    }
    signal.addEventListener('abort', interrupt, { once: true })
    let hevc = false
    try {
      const { client, ready } = await connection
      signal.throwIfAborted()
      hevc = ready.videoCodec === 'hevc'
      const time = Math.min(request.time, ready.duration)
      let reply
      try {
        reply = await client.request({ type: 'keyframe', time, cachedTime: this.last?.time })
        if (reply.type !== 'video') throw new Error('无法读取关键帧')
        if (!reply.frame) {
          if (this.last && this.last.time === reply.timestamp) return this.last.url
          throw new Error('没有预览关键帧')
        }
      } catch (error) {
        // 关键帧缺失或不能独立解码时才取精确帧，始终只向界面发布一次。
        if (connection !== this.connection) throw error
        signal.throwIfAborted()
        keyframe = false
        await client.request({ type: 'seek', time })
        signal.throwIfAborted()
        reply = await client.request({ type: 'video', single: true })
        if (reply.type !== 'video' || !reply.frame) throw new Error('没有预览画面')
      }
      const url = await renderThumbnail(reply.frame, reply.rotation, request)
      if (keyframe && connection === this.connection) this.last = { time: reply.timestamp, url }
      return url
    } catch (error) {
      if (connection !== this.connection || (signal.aborted && error === signal.reason)) throw error
      this.close()
      if (hevc && !this.software && error instanceof HdrFrameLayoutError) {
        this.software = true
        signal.throwIfAborted()
        return this.capture(request)
      }

      throw error
    } finally {
      clearTimeout(stalled)
      signal.removeEventListener('abort', interrupt)
      if (connection === this.connection) this.idle = setTimeout(this.close, 30000)
    }
  }
}
