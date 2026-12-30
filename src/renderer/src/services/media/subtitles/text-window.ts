import type { CuePosition, MatroskaSubtitles, SubtitleCue } from './matroska'
import { SubtitleError } from '@marchen-dev/shared/media'

/** 仅走字幕索引，不调用缺索引时会扫描全片的 cues()。每个实例对应一次选轨。 */
export class IndexedTextWindow {
  private readonly seen = new Set<string>()
  private textBytes = 0
  private active?: AbortController

  constructor(
    private readonly reader: Pick<MatroskaSubtitles, 'readTextCue'>,
    private readonly track: number,
    private readonly index: readonly CuePosition[],
  ) {
    if (!index.length) throw new SubtitleError('unsupported_format', '字幕缺少可用索引')
  }

  /** 新事件传给 publish 后立即标记已读，未传回调时整批成功后返回。覆盖区间按媒体时间计，未知时长的事件最多回溯 10 秒。 */
  async load(
    time: number,
    ahead: number,
    signal: AbortSignal,
    publish?: (events: SubtitleCue[]) => void,
  ): Promise<SubtitleCue[]> {
    signal.throwIfAborted()
    if (!Number.isFinite(time) || !(ahead > 0 && ahead <= 30))
      throw new RangeError('字幕读取窗口无效')
    this.active?.abort()
    this.active = undefined
    const pending = new Map<string, CuePosition>()
    for (const cue of this.index) {
      if (cue.time >= time + ahead) continue
      if (cue.time < time && cue.time + (cue.duration ?? 10) <= time) continue
      const key = `${cue.cluster}:${cue.relative}`
      if (!this.seen.has(key)) pending.set(key, cue)
      if (pending.size > 256) throw new SubtitleError('too_large', '字幕窗口事件过多')
    }
    const controller = new AbortController()
    this.active = controller
    const request = AbortSignal.any([signal, controller.signal])
    const positions = [...pending.entries()]
    const result: SubtitleCue[] = []
    let bytes = this.textBytes
    const read = async ([key, position]: [string, CuePosition]) => {
      const cue = await this.reader.readTextCue(this.track, position, request)
      request.throwIfAborted()
      if (cue) {
        bytes += cue.text.length * 2
        if (bytes > 8 * 1024 * 1024) throw new SubtitleError('too_large', '字幕文本超过预算')
      }
      if (!publish) return cue
      // 同组另一条可能仍在重试，成功的事件立即交给渲染器。
      if (cue) publish([cue])
      this.textBytes = bytes
      this.seen.add(key)
      return null
    }
    try {
      for (let i = 0; i < positions.length; i += 2) {
        request.throwIfAborted()
        const group = await Promise.allSettled(positions.slice(i, i + 2).map(read))
        request.throwIfAborted()
        for (const item of group) {
          if (item.status === 'rejected') throw item.reason
          if (item.value) result.push(item.value)
        }
      }
      if (!publish) {
        this.textBytes = bytes
        for (const key of pending.keys()) this.seen.add(key)
      }
      return result
    } finally {
      controller.abort()
      if (this.active === controller) this.active = undefined
    }
  }
}
