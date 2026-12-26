import type { CompatSource } from './protocol'
import { REMOTE_LIMITS } from '@marchen/shared/media/remote'

export const defaultDecoderLimits = { cacheBytes: 32 * 1024 * 1024, timeoutMs: 15_000 }

// 高码率远程正片定位时，音视频解码会回读同一段数据。预览和缩略图有独立 Worker，不扩大其缓存。
const remotePlaybackLimits = {
  cacheBytes: 128 * 1024 * 1024,
  timeoutMs: REMOTE_LIMITS.playbackTimeout,
}

export function decoderLimits(source: CompatSource, videoOnly = false) {
  return source.kind === 'url' && source.remote && !videoOnly
    ? remotePlaybackLimits
    : defaultDecoderLimits
}
