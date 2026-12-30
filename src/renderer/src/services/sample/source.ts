import type { VideoInfo } from '@marchen-dev/player-loading'
import type { SampleMediaSource } from '@marchen-dev/shared/media'
import { sampleHash } from '@marchen-dev/shared/media'
import { SAMPLE } from './manifest'

export const sampleUrl = (base: string): string =>
  `${base}/${SAMPLE.version}/${encodeURIComponent(SAMPLE.file)}`

/** 构造示例视频的 VideoInfo：hash 是固定的示例标识，不是内容指纹，所有持久化写入都按它跳过 */
export const createSampleVideo = (base: string): VideoInfo => {
  const hash = sampleHash(SAMPLE.id, SAMPLE.version)
  const source: SampleMediaSource = {
    kind: 'sample',
    sampleId: SAMPLE.id,
    url: sampleUrl(base),
    hash,
    name: SAMPLE.file,
    size: SAMPLE.size,
  }
  return { source, hash, size: SAMPLE.size, name: SAMPLE.file, playList: [] }
}
