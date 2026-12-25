import type { AudioSample } from 'mediabunny'
import type { DownmixLayout } from './audio-downmix'
import { createStereoDownmix } from './audio-downmix'

/** TrueHD 在 48 kHz 下每帧只有 40 个采样。合并为约 20 ms，避免每秒创建 1200 个 Web Audio 节点。 */
export async function* audioBlocks(
  samples: AsyncIterable<AudioSample>,
  trueHd: boolean,
  layout?: DownmixLayout,
) {
  let planes: Float32Array<ArrayBuffer>[] = []
  let timestamp = 0
  let sampleRate = 0
  let frames = 0
  // 新播放、切轨和跳转都会创建新的迭代器。只给手动混缩的开头做一次 5 ms 淡入。
  const stats = { limitedFrames: 0 }
  const downmix = createStereoDownmix(layout, stats)
  let fadedFrames = 0
  function flush() {
    const input = planes.map((plane) => plane.subarray(0, frames))
    const output = downmix(input, sampleRate)
    if (output !== input) {
      const fade = Math.round(sampleRate * 0.005)
      for (let i = 0; i < frames && fadedFrames < fade; i++, fadedFrames++) {
        const gain = fadedFrames / fade
        output[0][i] *= gain
        output[1][i] *= gain
      }
    }
    const block = {
      timestamp,
      sampleRate,
      duration: frames / sampleRate,
      planes: output,
      limitedFrames: output !== input ? stats.limitedFrames : undefined,
    }
    frames = 0
    return block
  }

  for await (const sample of samples) {
    try {
      // 时间戳有跳变或声道布局变化时，不能把后面的声音拼到前一段上。
      if (
        frames &&
        (sample.sampleRate !== sampleRate ||
          sample.numberOfChannels !== planes.length ||
          Math.abs((sample.timestamp - timestamp) * sampleRate - frames) > 1 ||
          frames + sample.numberOfFrames > planes[0].length)
      )
        yield flush()
      if (!frames) {
        timestamp = sample.timestamp
        sampleRate = sample.sampleRate
        const size = trueHd
          ? Math.max(sample.numberOfFrames, Math.round(sampleRate / 50))
          : sample.numberOfFrames
        planes = Array.from({ length: sample.numberOfChannels }, () => new Float32Array(size))
      }
      planes.forEach((plane, planeIndex) => {
        sample.copyTo(plane.subarray(frames), { format: 'f32-planar', planeIndex })
      })
      frames += sample.numberOfFrames
    } finally {
      sample.close()
    }
    if (frames === planes[0].length) yield flush()
  }
  if (frames) yield flush()
}
