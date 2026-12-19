import type { VideoSample, VideoSampleSink } from 'mediabunny'

// 追帧耗时达到约一个 24 fps 帧间隔后先交付已有画面，不再发起下一次读取。
const CATCH_UP_BUDGET_MS = 40

/** 一个媒体 Worker 对应一个读取器。仅替换视频解码器，音轨和容器时间轴保持不变。 */
export class VideoReader {
  private iterator?: AsyncIterator<VideoSample, void>
  private start = 0
  private lastTimestamp?: number

  constructor(
    private readonly sink: Pick<VideoSampleSink, 'samples'>,
    private readonly decoderErrors: WeakSet<object>,
    private enableSoftware?: () => void,
  ) {}

  async reset() {
    const previous = this.iterator
    this.iterator = undefined
    await previous?.return?.()
  }

  seek(time: number) {
    this.start = time
    this.lastTimestamp = undefined
    this.iterator = this.sink.samples(time)
  }

  /** 每次最多追 5 帧。只跳过已解码的过期画面，保留 HEVC 参考帧和片尾最后一帧。 */
  async readFrame(isCurrent: () => boolean, mediaTime?: number) {
    const started = performance.now()
    let sample = await this.next(isCurrent)
    let dropped = 0
    if (mediaTime === undefined) return { sample, dropped }
    try {
      while (sample && dropped < 5 && isCurrent()) {
        const duration = sample.duration > 0 ? sample.duration : 1 / 30
        if (
          sample.timestamp + duration > mediaTime ||
          performance.now() - started >= CATCH_UP_BUDGET_MS
        )
          break
        const next = await this.next(isCurrent)
        if (!next) break
        sample.close()
        sample = next
        dropped++
      }
      return { sample, dropped }
    } catch (error) {
      sample?.close()
      throw error
    }
  }

  async next(isCurrent: () => boolean): Promise<VideoSample | undefined> {
    const iterator = this.iterator
    if (!iterator) return
    let sample: VideoSample | undefined
    try {
      sample = (await iterator.next()).value ?? undefined
    } catch (error) {
      if (!isCurrent() || iterator !== this.iterator) return
      // 只接受 VideoDecoder.error 回调传出的同一对象，读流、解封装及音频错误不参与回退。
      if (!this.enableSoftware || !(error instanceof Object) || !this.decoderErrors.has(error))
        throw error
      const enable = this.enableSoftware
      this.enableSoftware = undefined
      enable()
      // Mediabunny 在 next 抛错时已关闭原解码器。新迭代器会从关键帧开始解码。
      const last = this.lastTimestamp
      const software = this.sink.samples(last ?? this.start)
      this.iterator = software
      sample = (await software.next()).value ?? undefined
      // 从播放中间恢复时，丢弃已交付的帧。首帧定位则保留覆盖目标时刻的帧。
      while (sample && isCurrent()) {
        if (last === undefined || sample.timestamp > last) break
        sample.close()
        sample = (await software.next()).value ?? undefined
      }
    }
    if (!isCurrent()) {
      sample?.close()
      return
    }
    if (sample) this.lastTimestamp = sample.timestamp
    return sample
  }
}
