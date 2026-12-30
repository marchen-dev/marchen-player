import type { MediaInput } from '@marchen-dev/player'
import type { DurableMediaSource } from '@marchen-dev/shared/media'
import type { PlaybackResource } from '@renderer/services/player-runtime/platform/media-resource'
import { isStreamedKind } from '@marchen-dev/shared/media'

export const assetsBaseURL = () =>
  new URL(`${import.meta.env.BASE_URL}marchen/`, document.baseURI).href

/** 只把可撤销的播放租约交给 SDK，预览始终按区间读取，避免额外创建 video。 */
export function toMediaInput(
  source: DurableMediaSource,
  resource: PlaybackResource,
  native = true,
): MediaInput {
  if (source.kind === 'web-file') {
    resource.close()
    return source.file
  }
  const lease = resource.acquire()
  let released = false
  return {
    name: source.name,
    size: source.size,
    remote: isStreamedKind(source),
    ...(isStreamedKind(source) && { maxReadSize: 8 * 1024 * 1024 }),
    ...(native ? { nativeUrl: resource.url } : {}),
    read: lease.source.read,
    release: () => {
      if (released) return
      released = true
      lease.release()
      resource.close()
    },
  }
}
