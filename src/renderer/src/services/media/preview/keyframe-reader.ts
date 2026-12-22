import type { InputVideoTrack, VideoSample } from 'mediabunny'
import { EncodedPacketSink } from 'mediabunny'
import { createHevcDecoder } from '../hevc-decoder'
import { NearestKeyframe } from './nearest-keyframe'

/** 只在预览 Worker 使用。外层队列串行调用，flush 完成后才允许下一次跳转。 */
export class KeyframeReader {
  private readonly packets: NearestKeyframe
  private native?: VideoDecoder
  private wasm?: InstanceType<ReturnType<typeof createHevcDecoder>>
  private output?: VideoFrame
  constructor(
    private track: InputVideoTrack,
    private config: VideoDecoderConfig,
    private software: boolean,
    private assetBase: string,
    remote: boolean,
  ) {
    this.packets = new NearestKeyframe(new EncodedPacketSink(track), remote)
  }

  private receive = (frame: VideoFrame) => {
    this.output?.close()
    this.output = frame
  }

  async read(time: number, cachedTime?: number) {
    const packet = await this.packets.find(time)
    if (!packet) throw new Error('没有可用的预览关键帧')
    const metadata = {
      timestamp: packet.timestamp,
      duration: packet.duration,
      rotation: await this.track.getRotation(),
    }
    if (packet.timestamp === cachedTime) return { ...metadata, frame: null }
    try {
      if (this.software) {
        if (!this.wasm) {
          const Decoder = createHevcDecoder({
            assetBase: this.assetBase,
            threads: 1,
            shouldDecode: () => true,
          })
          this.wasm = new Decoder()
          Object.assign(this.wasm, {
            config: this.config,
            onSample: (sample: VideoSample) => {
              try {
                this.receive(sample.toVideoFrame())
              } finally {
                sample.close()
              }
            },
          })
          await this.wasm.init()
        } else await this.wasm.resetForPreview()
        await this.wasm.decode(packet)
        await this.wasm.flush()
      } else {
        if (!this.native || this.native.state === 'closed') {
          this.native = new VideoDecoder({
            output: this.receive,
            error: () => {
              /* flush 失败由调用方回退 */
            },
          })
          this.native.configure(this.config)
        }
        this.native.decode(packet.toEncodedVideoChunk())
        await this.native.flush()
      }
      const frame = this.output
      if (!frame) throw new Error('关键帧解码没有输出')
      this.output = undefined
      return { ...metadata, frame }
    } catch (error) {
      this.output?.close()
      this.output = undefined
      await this.wasm?.close()
      this.wasm = undefined
      throw error
    }
  }
}
