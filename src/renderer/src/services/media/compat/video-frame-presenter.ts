import { DisplayTiming } from './playback-timing'

type VideoGenerator = MediaStreamTrack & { writable: WritableStream<VideoFrame> }
type GeneratorConstructor = new (options: { kind: 'video' }) => VideoGenerator

export const getVideoGenerator = () =>
  (globalThis as unknown as { MediaStreamTrackGenerator?: GeneratorConstructor })
    .MediaStreamTrackGenerator

/** 仅负责显示已解码帧；音频和媒体时间属于兼容适配器。 */
export class VideoFramePresenter {
  readonly timing = import.meta.env.DEV ? new DisplayTiming() : undefined
  private generation = 0
  private track?: VideoGenerator
  private writer?: WritableStreamDefaultWriter<VideoFrame>
  private started?: Promise<void>
  private removeStartListener?: () => void
  private callback?: number
  private cancel?: (reason: Error) => void
  private confirmation?: { timestamp: number; sourceTime: number; resolve: () => void }
  private pendingWrite?: Promise<void>
  private pendingOutput?: VideoFrame
  private lastTimestamp = -1
  private closed = false
  private observed = false
  submittedFrames = 0
  presentedFrames = 0
  sourceTransfer?: string
  sourcePrimaries?: string

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly timeoutMs = 10_000,
  ) {
    video.muted = true
    video.playsInline = true
  }

  /** 同一影片内只取消旧任务。保留轨道和最后画面，已交给 writer 的帧必须按序写完。 */
  resetQueue() {
    if (import.meta.env.DEV) this.timing?.reset()
    this.generation++
    this.cancel?.(new DOMException('视频呈现已取消', 'AbortError'))
    this.cancel = undefined
    this.confirmation = undefined
  }

  disconnect() {
    this.resetQueue()
    this.detach()
  }

  private detach() {
    if (import.meta.env.DEV) this.timing?.reset()
    this.removeStartListener?.()
    this.removeStartListener = undefined
    this.started = undefined
    if (this.callback !== undefined) this.video.cancelVideoFrameCallback(this.callback)
    this.callback = undefined
    this.track?.stop()
    void this.writer?.abort().catch(() => {})
    this.writer = undefined
    this.track = undefined
    this.pendingWrite = undefined
    this.pendingOutput?.close()
    this.pendingOutput = undefined
    this.video.srcObject = null
    this.observed = false
  }

  private connect() {
    const Generator = getVideoGenerator()
    if (!Generator || typeof this.video.requestVideoFrameCallback !== 'function')
      throw new Error('当前环境不支持兼容内核的视频呈现')
    const track = new Generator({ kind: 'video' })
    this.track = track
    this.writer = track.writable.getWriter()
    // 挂载期间也可能跳转，loadstart 属于轨道，不属于任何一次 present。
    this.started = new Promise<void>((resolve) => {
      const onStart = () => resolve()
      this.video.addEventListener('loadstart', onStart, { once: true })
      this.removeStartListener = () => this.video.removeEventListener('loadstart', onStart)
    })
    const observe: VideoFrameRequestCallback = (_, metadata) => {
      if (this.track !== track) return
      this.presentedFrames++
      const target = this.confirmation
      // Chromium 复用底层帧时会回报源 PTS，也可能回报包装帧时间。不能用旧画面的回调确认新位置。
      const pts = Math.round(metadata.mediaTime * 1e6)
      if (import.meta.env.DEV) this.timing?.observe(pts, metadata.expectedDisplayTime)
      if (target && (pts === target.sourceTime || pts === target.timestamp)) {
        this.observed = true
        this.confirmation = undefined
        target.resolve()
      }
      this.callback = this.video.requestVideoFrameCallback(observe)
    }
    this.video.srcObject = new MediaStream([track])
    this.callback = this.video.requestVideoFrameCallback(observe)
  }

  async present(frame: VideoFrame, current: () => boolean, rotation = 0, waitForDisplay = false) {
    if (this.closed || !current()) {
      frame.close()
      return
    }
    if (this.cancel) {
      frame.close()
      throw new Error('视频呈现队列已满')
    }
    const generation = this.generation
    const valid = () => generation === this.generation && current()
    try {
      const reused = Boolean(this.writer)
      try {
        await this.submit(frame, valid, rotation, waitForDisplay)
      } catch (error) {
        // 复用轨道失效时只重建一次。取消、换源或新建轨道本身失败时不重试。
        if (!valid() || !reused) throw error
        this.detach()
        await this.submit(frame, valid, rotation, true)
      }
    } finally {
      frame.close()
    }
  }

  private async submit(
    frame: VideoFrame,
    valid: () => boolean,
    rotation: number,
    waitForDisplay: boolean,
  ) {
    if (this.track?.readyState === 'ended') throw new Error('视频输出轨道已结束')
    if (!this.writer) this.connect()
    const writer = this.writer!
    const generation = this.generation
    let timeout: ReturnType<typeof setTimeout> | undefined
    const cancelled = new Promise<never>((_, reject) => {
      this.cancel = reject
      timeout = setTimeout(() => reject(new Error('视频呈现超时')), this.timeoutMs)
    })
    try {
      // 新轨道启动或底层 video 被暂停时才请求播放。连续帧直接写入，避免逐帧触发媒体播放任务。
      const playing = !this.observed || this.video.paused ? this.video.play() : undefined
      if (playing) {
        // 不能先等 play 完成，浏览器可能等到第一帧才兑现 play。
        const ready = Promise.all([this.started, this.pendingWrite])
        await Promise.race([ready, playing.then(() => ready), cancelled])
      } else if (this.pendingOutput && this.pendingWrite) {
        // 跳转可能取消了上一帧的等待，但 writer 还没有释放它。
        await Promise.race([this.pendingWrite, cancelled])
      }
      if (!valid()) throw new DOMException('视频呈现已取消', 'AbortError')
      const timestamp = Math.max(this.lastTimestamp + 1, Math.round(performance.now() * 1000))
      this.lastTimestamp = timestamp
      const displayed =
        waitForDisplay || !this.observed
          ? new Promise<void>((resolve) => {
              this.confirmation = { timestamp, sourceTime: frame.timestamp, resolve }
            })
          : undefined
      this.sourceTransfer = frame.colorSpace.transfer ?? undefined
      this.sourcePrimaries = frame.colorSpace.primaries ?? undefined
      const init: VideoFrameInit & { rotation: number } = { timestamp, rotation }
      const output = new VideoFrame(frame, init)
      if (import.meta.env.DEV) this.timing?.submit(timestamp, frame.timestamp)
      // 取消等待不能提前关闭正在写入的包装帧，下一代在同一轨道上等待这次写入结束。
      const writing = this.write(writer, output)
      this.pendingWrite = writing
      await Promise.race([playing ? Promise.all([playing, writing]) : writing, cancelled])
      if (!valid()) throw new DOMException('视频呈现已取消', 'AbortError')
      this.submittedFrames++
      if (displayed) await Promise.race([displayed, cancelled])
    } finally {
      clearTimeout(timeout)
      if (generation === this.generation) {
        this.cancel = undefined
        this.confirmation = undefined
      }
    }
  }

  private async write(writer: WritableStreamDefaultWriter<VideoFrame>, output: VideoFrame) {
    this.pendingOutput = output
    try {
      await writer.write(output)
    } finally {
      if (this.pendingOutput === output) {
        this.pendingOutput = undefined
        output.close()
      }
    }
  }

  dispose() {
    if (this.closed) return
    this.closed = true
    this.disconnect()
  }
}
