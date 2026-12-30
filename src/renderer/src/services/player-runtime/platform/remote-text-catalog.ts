import type { DurableMediaSource } from '@marchen-dev/shared/media'
import type { ResolvedTextSubtitleTrack, SubtitleTrackDescriptor } from './ports'
import { ByteSourceError } from '@marchen-dev/player'
import { SubtitleError } from '@marchen-dev/shared/media'
import { t } from '@renderer/lib/i18n'
import { telemetry } from '@renderer/services/telemetry/client'
import {
  reportSubtitleFailure,
  toUnsupportedSubtitleCodec,
} from '@renderer/services/telemetry/subtitles'
import { MatroskaSubtitles } from '../../media/subtitles/matroska'
import { textSubtitlesToAss } from '../../media/subtitles/text'
import { IndexedTextWindow } from '../../media/subtitles/text-window'
import { RemoteTextSession } from '../subtitles/remote-text'
import { openPlaybackResource } from './media-resource'

/** 只有桌面端媒体目录使用此路径。Web、示例和由服务器提取字幕的来源保持原策略。 */
export const supportsRemoteText = (source: DurableMediaSource) =>
  (source.kind === 'remote-url' ||
    (source.kind === 'provider-item' && source.provider === 'webdav')) &&
  /\.(?:mkv|mk3d|webm)$/i.test(source.name)

// 仅重试失败的 Range，不重复获取本批已经读完的字幕块。每次尝试都消耗原预算。
const retryDelays = [1000, 3000, 8000]

export async function readRemoteSubtitleRange(
  read: (attempt: AbortSignal) => Promise<Uint8Array>,
  signal: AbortSignal,
) {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted()
    try {
      return await read(AbortSignal.any([signal, AbortSignal.timeout(10000)]))
    } catch (cause) {
      signal.throwIfAborted()
      if (cause instanceof SubtitleError) throw cause
      if (
        cause instanceof ByteSourceError &&
        (cause.code !== 'network' || cause.details.retryable === false)
      )
        throw new SubtitleError('read_failed', '远程字幕读取失败', { cause })
      const delay = retryDelays[attempt]
      if (delay === undefined) throw new SubtitleError('read_failed', '远程字幕读取失败', { cause })
      await new Promise<void>((resolve) => {
        const finish = () => {
          clearTimeout(timer)
          signal.removeEventListener('abort', finish)
          resolve()
        }
        const timer = setTimeout(finish, delay)
        signal.addEventListener('abort', finish, { once: true })
      })
    }
  }
}

async function openReader(source: DurableMediaSource, signal: AbortSignal, timeout: number) {
  const lifetime = new AbortController()
  const opening = AbortSignal.any([signal, AbortSignal.timeout(timeout)])
  const abort = () => lifetime.abort(opening.reason)
  opening.throwIfAborted()
  opening.addEventListener('abort', abort, { once: true })
  try {
    const resource = await openPlaybackResource(source, lifetime.signal)
    const lease = resource.acquire()
    let closed = false
    const close = () => {
      if (closed) return
      closed = true
      lease.release()
      resource.close()
      lifetime.abort()
    }
    try {
      const stats = { read_bytes: 0, range_retries: 0 }
      let remaining = 8 * 1024 * 1024
      let requests = 160
      const reader = await MatroskaSubtitles.open(
        {
          size: lease.source.size,
          read: (start, end, caller) => {
            let attempts = 0
            return readRemoteSubtitleRange(async (attempt) => {
              remaining -= end - start
              if (--requests < 0 || remaining < 0)
                throw new SubtitleError('too_large', '远程字幕读取超出预算')
              if (attempts++ > 0) stats.range_retries++
              const bytes = await lease.source.read(start, end, attempt)
              stats.read_bytes += bytes.byteLength
              return bytes
            }, caller ?? lifetime.signal)
          },
        },
        opening,
        64 * 1024,
      )
      opening.throwIfAborted()
      return {
        reader,
        close,
        stats,
        beginPlayback: () => {
          remaining = 32 * 1024 * 1024
          requests = 12000
        },
      }
    } catch (error) {
      close()
      throw error
    }
  } catch (error) {
    lifetime.abort()
    throw error
  } finally {
    opening.removeEventListener('abort', abort)
  }
}

export async function listRemoteText(
  source: DurableMediaSource,
  signal = new AbortController().signal,
): Promise<SubtitleTrackDescriptor[]> {
  if (!supportsRemoteText(source)) return []
  try {
    const { reader, close } = await openReader(source, signal, 5000)
    try {
      return reader.tracks
        .filter((track) => track.kind === 'text' && track.supported)
        .map((track) => ({
          id: `embedded:${track.number}`,
          title: track.title || t('player:subtitle.embedded', { number: track.number }),
          language: track.language,
          origin: 'embedded',
          kind: 'text',
          embedded: { number: track.number, uid: track.uid, codec: track.codec },
        }))
    } finally {
      close()
    }
  } catch (error) {
    signal.throwIfAborted()
    reportSubtitleFailure('catalog', error)
    return []
  }
}

export async function resolveRemoteText(
  source: DurableMediaSource,
  option: SubtitleTrackDescriptor,
  signal = new AbortController().signal,
): Promise<ResolvedTextSubtitleTrack> {
  if (!supportsRemoteText(source) || !option.embedded || option.kind === 'bitmap')
    throw new SubtitleError('unsupported_format', '不支持该远程字幕轨')
  const startedAt = performance.now()
  const { reader, close, beginPlayback, stats } = await openReader(source, signal, 10000)
  try {
    const track = reader.tracks.find((item) => item.number === option.embedded?.number)
    if (
      !track?.supported ||
      track.kind !== 'text' ||
      track.uid !== option.embedded.uid ||
      track.codec !== option.embedded.codec
    )
      throw new SubtitleError('track_missing', '字幕轨信息已变化，请重新选择')
    const index = await reader.cueIndex(
      track.number,
      AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      { remote: true },
    )
    if (!index)
      throw new SubtitleError('unsupported_format', '无法读取远程字幕索引，请改用外挂字幕')
    beginPlayback()
    const session = new RemoteTextSession(
      new IndexedTextWindow(reader, track.number, index),
      track.codec,
    )
    let released = false
    const header =
      track.codec === 'S_TEXT/UTF8'
        ? textSubtitlesToAss([])
        : `${track.header.replace(/\[Events\][\s\S]*$/i, '').trimEnd()}\n[Events]\n`
    const url = URL.createObjectURL(new Blob([header], { type: 'text/plain;charset=utf-8' }))
    return {
      ...option,
      kind: 'text',
      url,
      session,
      release: () => {
        if (released) return
        released = true
        const { firstCueAt, ...summary } = session.stats
        session.close()
        URL.revokeObjectURL(url)
        close()
        telemetry.capture('subtitle_remote_text_session', {
          ...stats,
          ...summary,
          source_type: source.kind === 'provider-item' ? 'webdav' : 'remote-url',
          codec: toUnsupportedSubtitleCodec(track.codec),
          first_cue_ms: firstCueAt === undefined ? undefined : Math.round(firstCueAt - startedAt),
        })
      },
    }
  } catch (error) {
    close()
    throw error
  }
}
