import type { MediaAudioTrack } from '@renderer/features/player/session/types'
import type { SubtitleSource } from '../media/subtitles/matroska'
import type { PlaybackResource } from './platform/media-resource'
import { UserError } from '@marchen/shared/errors'
import { ALL_FORMATS, CustomSource, Input } from 'mediabunny'
import { findAlternateAudio, findAudioFallback } from './audio-preference'

// 所有候选轨共享一次预算。手动切轨期间原音轨继续播放，可以多等一会儿。
const LOCAL = { bytes: 8 * 1024 * 1024, reads: 128, ms: 300 }
const STREAMED = { bytes: 512 * 1024, reads: 16, ms: 150 }

export type AudioAvailability = 'present' | 'empty' | 'unknown'

export function requireAudioData(status: AudioAvailability) {
  if (status === 'empty') throw new UserError('playback.empty_audio', '该音轨没有音频数据')
  if (status === 'unknown')
    throw new UserError('playback.unverified_audio', '暂时无法确认该音轨有音频数据，请重试')
}

/** 空 MKV 音轨的首包查找可能扫描到片尾。使用独立 Input，超时直接取消底层读取。 */
export class AudioProbe {
  private readonly starts = new Map<number, number | null>()
  private active?: AbortController
  private exhausted = false

  constructor(
    private readonly source: SubtitleSource,
    private readonly streamed: boolean,
  ) {}

  cancel() {
    this.active?.abort()
  }

  timestamp(id: number) {
    return this.starts.get(id)
  }

  async check(id: number): Promise<AudioAvailability> {
    if (!this.starts.has(id))
      await this.run(true, async (first) => {
        await first(id)
      })
    if (!this.starts.has(id)) return 'unknown'
    return this.starts.get(id) === null ? 'empty' : 'present'
  }

  async fallback(tracks: readonly MediaAudioTrack[], selectedId: number) {
    return this.run(false, (first) => findAudioFallback(tracks, selectedId, first))
  }

  /** 兼容内核接下来会直接解码。读取超限时只使用确实有数据的备选轨，不把原轨标为空。 */
  async forPlayback(tracks: readonly MediaAudioTrack[], selectedId: number) {
    const selected = tracks.find((track) => track.id === selectedId)
    if (!selected) return
    const fallback = await this.fallback(tracks, selectedId)
    if (fallback !== undefined || !this.exhausted) return fallback
    // 远程启动预算较小，可能连首个 Cluster 都没读完。先用手动切轨的额度复核。
    if (this.streamed && !this.starts.has(selectedId)) {
      const status = await this.check(selectedId)
      if (status === 'present' || (status === 'unknown' && !this.exhausted)) return
    }
    return this.run(true, (first) => findAlternateAudio(tracks, selected, first))
  }

  private async run<T>(
    manual: boolean,
    action: (first: (id: number) => Promise<number | null | undefined>) => Promise<T>,
  ) {
    this.cancel()
    this.exhausted = false
    const controller = new AbortController()
    this.active = controller
    const budget = this.streamed ? STREAMED : LOCAL
    const ms = manual ? 2000 : budget.ms
    let remaining = manual && this.streamed ? 4 * 1024 * 1024 : budget.bytes
    let reads = manual ? LOCAL.reads : budget.reads
    const deadline = performance.now() + ms
    const input = new Input({
      formats: ALL_FORMATS,
      source: new CustomSource({
        getSize: () => this.source.size,
        prefetchProfile: 'fileSystem',
        handleUnhandledError: () => {},
        maxCacheSize: remaining,
        read: (start, end) => {
          controller.signal.throwIfAborted()
          remaining -= end - start
          if (remaining < 0 || --reads < 0) {
            this.exhausted = true
            throw new Error('音轨探测超过读取预算')
          }
          if (performance.now() >= deadline) throw new Error('音轨探测超时')
          return this.source.read(start, end, controller.signal)
        },
      }),
    })
    const timer = setTimeout(() => controller.abort(), ms)
    try {
      const cancelled = new Promise<undefined>((resolve) => {
        controller.signal.addEventListener('abort', () => resolve(undefined), { once: true })
      })
      const result = action(async (id) => {
        if (this.starts.has(id)) return this.starts.get(id)
        const track = (await input.getAudioTracks()).find((item) => item.id === id)
        if (!track) return undefined
        const timestamp = await track.getFirstTimestampOrNull()
        controller.signal.throwIfAborted()
        this.starts.set(id, timestamp)
        return timestamp
      })
      return await Promise.race([result, cancelled])
    } catch {
      // 未知不等于空轨。启动时保留原选择，手动切换时保留正在播放的音轨。
      return undefined
    } finally {
      clearTimeout(timer)
      controller.abort()
      input.dispose()
      if (this.active === controller) this.active = undefined
    }
  }
}

export async function probeNativeAudioFallback(
  resource: Pick<PlaybackResource, 'acquire'>,
  tracks: readonly MediaAudioTrack[],
  selectedId: number | undefined,
  streamed: boolean,
) {
  if (selectedId === undefined || tracks.length < 2) return
  const lease = resource.acquire()
  try {
    return await new AudioProbe(lease.source, streamed).fallback(tracks, selectedId)
  } finally {
    lease.release()
  }
}
