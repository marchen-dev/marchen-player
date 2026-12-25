import type { InputAudioTrack } from 'mediabunny'
import { EncodedPacketSink } from 'mediabunny'

// 解码后的顺序为 FL FR FC，5.0 追加 L/R 环绕，6.1 追加 LFE BC SL SR，7.1 追加 LFE BL BR SL SR。
// 这里的数字只标识已确认的标准布局，不能用任意音轨的声道数直接代替。
export type DownmixLayout = 3 | 5 | 7 | 8

function standardLayout(channels: number): DownmixLayout | undefined {
  if (channels === 3 || channels === 5 || channels === 7 || channels === 8) return channels
  return undefined
}

/** 只识别常见布局。AC-3 等读取帧头，AAC 和 Opus 使用解码配置。 */
export function identifyLayout(
  codec: string,
  channels: number,
  data: Uint8Array,
): DownmixLayout | undefined {
  const layout = standardLayout(channels)
  if (!layout) return
  switch (codec) {
    case 'truehd': {
      // Major Sync 后 32 位格式字段包含 6 声道和 8 声道呈现的扬声器位图。
      if (
        data.length < 12 ||
        new DataView(data.buffer, data.byteOffset).getUint32(4) !== 0xF8726FBA
      )
        return
      const extended = ((data[10] & 0x1F) << 8) | data[11]
      const base = ((data[9] & 15) << 1) | (data[10] >> 7)
      const mask = extended || base
      if (mask === ({ 3: 0x03, 5: 0x0B, 7: 0x8F, 8: 0x4F } as const)[layout]) return layout
      return
    }
    case 'ac3':
    case 'eac3': {
      if (data.length < 7 || data[0] !== 0x0B || data[1] !== 0x77) return
      const ac3 = codec === 'ac3'
      const mode = ac3 ? data[6] >> 5 : (data[4] >> 1) & 7
      // acmod 3 和 7 的 LFE 标志分别位于中心混音、中心和环绕混音参数之后。
      if (ac3 ? data[6] & (mode === 3 ? 4 : 1) : data[4] & 1) return
      if ((mode === 3 && layout === 3) || (mode === 7 && layout === 5)) return layout
      return
    }
    case 'dts': {
      // 仅处理大端 DTS Core 3/0 和 3/2，无低频声道。
      if (
        data.length < 11 ||
        new DataView(data.buffer, data.byteOffset).getUint32(0) !== 0x7FFE8001 ||
        data[10] & 6
      )
        return
      const mode = ((data[7] & 15) << 2) | (data[8] >> 6)
      if ((mode === 5 && layout === 3) || (mode === 9 && layout === 5)) return layout
      return
    }
    case 'aac': {
      // AudioSpecificConfig 显式采样率、扩展对象类型或自定义 PCE 不猜测布局。
      if (data.length < 2 || data[0] >> 3 === 31 || ((data[0] & 7) === 7 && data[1] & 128)) return
      const config = (data[1] >> 3) & 15
      if (
        ((config === 7 || config === 12) && layout === 8) ||
        (config === 11 && layout === 7) ||
        (config === layout && (layout === 3 || layout === 5))
      )
        return layout
      return
    }
    case 'opus':
      // 映射族 1 经 WebCodecs 解码后使用标准扬声器顺序。
      if (
        data.length >= 21 + channels &&
        data[18] === 1 &&
        data[9] === channels &&
        new TextDecoder().decode(data.subarray(0, 8)) === 'OpusHead'
      )
        return layout
      return
    case 'flac':
      // FLAC 标准通道分配（RFC 9639）。
      return layout
    default:
      return undefined
  }
}

export async function resolveDownmixLayout(track: InputAudioTrack, codec: string | null) {
  if (!codec) return
  const count = await track.getNumberOfChannels()
  if (!standardLayout(count)) return
  let bytes: Uint8Array = new Uint8Array(0)
  if (codec === 'aac' || codec === 'opus') {
    const description = (await track.getDecoderConfig())?.description
    if (!description) return
    return identifyLayout(
      codec,
      count,
      ArrayBuffer.isView(description)
        ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
        : new Uint8Array(description),
    )
  }
  if (['truehd', 'ac3', 'eac3', 'dts'].includes(codec)) {
    // 布局探测是可选的；首包不可读时仍由正常解码流程决定能否播放。
    const first = await new EncodedPacketSink(track).getFirstPacket().catch(() => null)
    if (!first) return
    bytes = first.data
  }
  return identifyLayout(codec, count, bytes)
}

// 满幅阶跃在 SoundTouch 倍速插值后会过冲。限制混缩峰值，给后续处理留约 5.2 dB 余量。
const ceiling = 0.55
const center = Math.SQRT1_2
const safe = (value: number) => (Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0)

/** 每个播放迭代器独立维护增益，跨块连续。左右联动以保持声像，不做音量补偿。 */
export function createStereoDownmix(layout?: DownmixLayout, stats?: { limitedFrames: number }) {
  let gain = 1
  let hold = 0
  return (planes: Float32Array<ArrayBuffer>[], sampleRate: number) => {
    if (!layout || planes.length !== layout) return planes
    const frames = planes[0].length
    const left = new Float32Array(frames)
    const right = new Float32Array(frames)
    let limitedFrames = 0
    const holdFrames = Math.round(sampleRate * 0.02)
    const release = 1 - Math.exp(-1 / (sampleRate * 0.08))
    for (let i = 0; i < frames; i++) {
      const c = center * safe(planes[2][i])
      let l = safe(planes[0][i]) + c
      let r = safe(planes[1][i]) + c
      if (layout === 5) {
        l += center * safe(planes[3][i])
        r += center * safe(planes[4][i])
      } else if (layout === 7) {
        const back = 0.5 * safe(planes[4][i])
        l += back + 0.5 * safe(planes[5][i])
        r += back + 0.5 * safe(planes[6][i])
      } else if (layout === 8) {
        l += 0.5 * (safe(planes[4][i]) + safe(planes[6][i]))
        r += 0.5 * (safe(planes[5][i]) + safe(planes[7][i]))
      }
      // 峰值即刻压低，保持 20 ms 避免跟随波形起伏，再按 80 ms 时间常数平滑恢复。
      const amplitude = Math.max(Math.abs(l), Math.abs(r))
      const limit = amplitude > ceiling ? ceiling / amplitude : 1
      if (limit < 1 && limit <= gain) {
        gain = limit
        hold = holdFrames
      } else if (hold > 0) {
        hold--
      } else {
        gain = Math.min(limit, gain + (1 - gain) * release)
      }
      if (amplitude > ceiling) limitedFrames++
      left[i] = l * gain
      right[i] = r * gain
    }
    if (stats) stats.limitedFrames = limitedFrames
    return [left, right]
  }
}
