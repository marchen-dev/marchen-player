import type { CompatReply } from './protocol'

type VideoReply = Extract<CompatReply, { type: 'video' }>

// 按 10-bit 4:2:0 每像素约 3 字节估算。只预算等候显示的帧，解码参考帧和正在写入的帧另计。
export function videoQueueLimit(width: number, height: number) {
  const bytes = Math.max(1, width * height * 3)
  return Math.max(1, Math.min(4, Math.floor((48 * 1024 * 1024) / bytes)))
}

/** 同一段连续解码的所有权边界。跳转更换整个队列，倍速变化可以保留它。 */
export class VideoQueue {
  private readonly frames: VideoReply[] = []
  reading = false
  presenting = false
  ended = false

  get length() {
    return this.frames.length
  }

  push(reply: VideoReply) {
    if (reply.frame) this.frames.push(reply)
    else this.ended = true
  }

  // 落后时交付已到期的最新一帧。即使整队都晚了也保留最后一帧，避免持续追帧导致黑屏或冻结。
  takeDue(time: number) {
    if (this.presenting || !this.frames.length || this.frames[0].timestamp > time) return
    while (this.frames.length > 1 && this.frames[1].timestamp <= time)
      this.frames.shift()!.frame!.close()
    return this.frames.shift()!
  }

  clear() {
    for (const reply of this.frames) reply.frame!.close()
    this.frames.length = 0
  }
}
