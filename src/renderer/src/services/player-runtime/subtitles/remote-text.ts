import type { SubtitleCue } from '../../media/subtitles/matroska'
import type { IndexedTextWindow } from '../../media/subtitles/text-window'
import { SubtitleError } from '@marchen-dev/shared/media'
import { assDialogue } from '../../media/subtitles/matroska'
import { textSubtitlesToAss } from '../../media/subtitles/text'
import { scaleAssFontSize } from './font-scale'

export interface AssStyle {
  _index: number
  Name: string
}

export function toLibassEvent(
  cue: SubtitleCue,
  codec: string,
  styles: Map<string, number>,
  scale: number,
) {
  const plain = codec === 'S_TEXT/UTF8'
  const { line, order } = plain
    ? {
        line: textSubtitlesToAss([cue]).slice(textSubtitlesToAss([]).length),
        order: Math.round(cue.start * 1000),
      }
    : assDialogue(cue, codec)
  const fields = scaleAssFontSize(`[Events]\n${line}`, scale)
    .slice('[Events]\nDialogue: '.length)
    .split(',')
  const [layer, , , style, name, left, right, vertical, effect, ...text] = fields
  const number = (value: string) => Number.parseInt(value, 10) || 0
  return {
    Start: Math.round(cue.start * 1000),
    Duration: Math.round((cue.end - cue.start) * 1000),
    ReadOrder: order,
    Layer: number(layer),
    Style: styles.get(style.trim().replace(/^\*/, '')) ?? styles.get('Default') ?? 0,
    Name: name,
    MarginL: number(left),
    MarginR: number(right),
    MarginV: number(vertical),
    Effect: effect,
    Text: text.join(','),
  }
}

export interface EventSink {
  createEvent: (event: ReturnType<typeof toLibassEvent>) => void
  getStyles: (done: (styles: AssStyle[]) => void, fail: (error: unknown) => void) => void
  setCurrentTime: (time: number) => void
}

/** 一个选轨会话内只追加。换字号时重新绑定样式并重放缓存，不重新下载。 */
export class RemoteTextSession {
  private readonly cues: SubtitleCue[] = []
  private writer?: (cues: SubtitleCue[]) => void
  private binding = 0
  private time = 0
  private start = -Infinity
  private end = -Infinity
  private pending?: AbortController
  private retryAfter = -Infinity
  private closed = false
  private interrupted = false
  private firstCueAt?: number
  private retries = 0
  private interruptions = 0
  private recoveries = 0

  get stats() {
    return {
      firstCueAt: this.firstCueAt,
      window_retries: this.retries,
      interruptions: this.interruptions,
      recoveries: this.recoveries,
      cue_count: this.cues.length,
    }
  }
  onReadStatus?: (error: unknown | null) => void
  private failure?: (error: unknown) => void

  constructor(
    private readonly window: Pick<IndexedTextWindow, 'load'>,
    private readonly codec: string,
  ) {}

  bind(sink: EventSink, scale: number, fail: (error: unknown) => void) {
    const binding = ++this.binding
    this.writer = undefined
    this.failure = fail
    sink.getStyles(
      (styles) => {
        if (this.closed || binding !== this.binding) return
        const ids = new Map(styles.map((style) => [style.Name, style._index]))
        this.writer = (cues) => {
          for (const cue of cues) sink.createEvent(toLibassEvent(cue, this.codec, ids, scale))
          if (cues.length) sink.setCurrentTime(this.time)
        }
        try {
          this.writer(this.cues)
        } catch (error) {
          fail(error)
        }
      },
      (error) => {
        if (!this.closed && binding === this.binding) fail(error)
      },
    )
  }

  sync(time: number, seeking: boolean) {
    if (this.closed || !this.writer || !Number.isFinite(time)) return
    this.time = Math.max(0, time)
    // 正在读取的范围只用于判定跳转，不能作为已完成的覆盖范围。
    const outside = this.time < this.start - 0.25 || this.time >= this.start + 30
    if (seeking || outside) {
      this.pending?.abort()
      this.pending = undefined
      this.start = this.end = this.retryAfter = -Infinity
      if (seeking) return
    }
    if (this.pending || this.time < this.retryAfter || this.end - this.time > 10) return
    const start = this.time
    const request = new AbortController()
    this.pending = request
    this.start = start
    void this.load(start, request.signal)
      .catch((error) => {
        if (!request.signal.aborted && !this.closed) this.failure?.(error)
      })
      .finally(() => {
        if (this.pending === request) this.pending = undefined
      })
  }

  private append(cues: SubtitleCue[]) {
    if (this.closed || !cues.length) return
    if (this.cues.length + cues.length > 10000)
      throw new SubtitleError('too_large', '远程字幕事件过多')
    this.cues.push(...cues)
    this.writer?.(cues)
    this.firstCueAt ??= performance.now()
  }

  private async load(time: number, signal: AbortSignal) {
    for (const ahead of [5, 30]) {
      const delays = [500, 1500]
      for (let attempt = 0; ; attempt++) {
        let writeFailure: unknown
        let remaining: SubtitleCue[]
        try {
          remaining = await this.window.load(time, ahead, signal, (events) => {
            try {
              this.append(events)
            } catch (error) {
              writeFailure = error
              throw error
            }
          })
        } catch (error) {
          if (signal.aborted || this.closed) return
          if (writeFailure) throw writeFailure
          if (!this.interrupted) {
            this.interruptions++
            this.onReadStatus?.(error)
          }
          this.interrupted = true
          if (
            attempt >= delays.length ||
            (error instanceof SubtitleError && error.reason !== 'read_failed')
          ) {
            // 耗尽重试后等播放推进再开新窗口，暂停时不循环请求。
            this.retryAfter = this.time + 5
            return
          }
          await waitForRetry(delays[attempt], signal)
          signal.throwIfAborted()
          this.retries++
          continue
        }
        this.append(remaining)
        if (signal.aborted || this.closed) return
        this.end = Math.max(this.end, time + ahead)
        break
      }
    }
    if (this.interrupted) {
      this.recoveries++
      this.interrupted = false
      this.onReadStatus?.(null)
    }
  }

  close() {
    this.closed = true
    this.pending?.abort()
    this.writer = undefined
    this.failure = undefined
    this.onReadStatus = undefined
    this.cues.length = 0
  }
}

function waitForRetry(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', done, { once: true })
  })
}
