import type { MediaAudioTrack } from '@marchen/playback-core'
import type { PlaybackResource } from './platform/media-resource'
import { ALL_FORMATS, CustomSource, Input } from 'mediabunny'
import { findAudioFallback } from './audio-preference'

// 空 MKV 音轨的首包查找可能一直扫描到片尾。独立 Input 限制累计读取，
// 超时或切源时释放探测租约，不取消主播放 Input，也不把预算耗尽当作空轨。
const LOCAL = { bytes: 8 * 1024 * 1024, ms: 300 }
const STREAMED = { bytes: 512 * 1024, ms: 150 }

export async function probeNativeAudioFallback(
  resource: Pick<PlaybackResource, 'acquire'>,
  tracks: readonly MediaAudioTrack[],
  selectedId: number | undefined,
  streamed: boolean,
) {
  const selected = tracks.find((track) => track.id === selectedId)
  if (!selected || tracks.length < 2) return
  const lease = resource.acquire()
  const budget = streamed ? STREAMED : LOCAL
  let remaining = budget.bytes
  const deadline = performance.now() + budget.ms
  const input = new Input({
    formats: ALL_FORMATS,
    source: new CustomSource({
      getSize: () => lease.source.size,
      prefetchProfile: 'none',
      maxCacheSize: budget.bytes,
      read: (start, end) => {
        remaining -= end - start
        if (remaining < 0 || performance.now() >= deadline) throw new Error('音轨探测超过预算')
        return lease.source.read(start, end)
      },
    }),
  })
  async function probe() {
    const audio = await input.getAudioTracks()
    return findAudioFallback(tracks, selectedId, async (id) =>
      audio.find((track) => track.id === id)?.getFirstTimestampOrNull(),
    )
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const timeout = new Promise<undefined>((resolve) => {
      timer = setTimeout(resolve, budget.ms, undefined)
    })
    return await Promise.race([probe(), timeout])
  } catch {
    // 可选探测失败仍按原选择开播，实际媒体读取错误由播放链路处理。
    return undefined
  } finally {
    clearTimeout(timer)
    input.dispose()
    lease.release()
  }
}
