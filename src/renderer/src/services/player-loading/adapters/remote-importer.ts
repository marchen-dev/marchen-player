import type { VideoInfo } from '@marchen-dev/player-loading'
import { openRemoteSource } from '@renderer/services/media/remote-source'
import { telemetry } from '@renderer/services/telemetry/client'
import { importRangedVideo } from './ranged-import'

/** 先核对候选，成功前不更改旧历史来源。 */
export async function importRemoteVideo(
  url: string,
  recordId?: string,
  signal = new AbortController().signal,
  playFirst = false,
): Promise<VideoInfo> {
  return importRangedVideo({
    historyKey: recordId,
    signal,
    playFirst,
    requirePrevious: Boolean(recordId),
    open: (lifetime, onProgress) => openRemoteSource(url, lifetime, onProgress),
    async createSource(range, matchHash, previous) {
      signal.throwIfAborted()
      if (
        recordId &&
        (previous?.source?.kind !== 'remote-url' ||
          !matchHash ||
          (previous.source.fingerprint
            ? previous.source.fingerprint.value !== matchHash
            : !range.versionKey ||
              previous.source.pendingVersionKey !== range.versionKey ||
              previous.source.url !== url) ||
          previous.source.size !== range.size)
      )
        throw new Error('无法确认与原视频内容一致，请作为新视频打开或更换链接')
      return {
        kind: 'remote-url' as const,
        hash: recordId ?? `remote:${crypto.randomUUID()}`,
        url,
        size: range.size,
        name: range.name,
        fingerprint: matchHash
          ? { algorithm: 'md5-prefix-16m' as const, value: matchHash, versionKey: range.versionKey }
          : undefined,
      }
    },
    report: (outcome) =>
      telemetry.capture('remote_import_result', {
        result: outcome.result,
        duration_ms: outcome.durationMs,
        fingerprint: outcome.fingerprint,
        fingerprint_deferred: outcome.deferred,
        restoring: Boolean(recordId),
        received_bytes: outcome.receivedBytes,
        ...(outcome.result === 'failed' ? { error_code: 'remote_import_failed' as const } : {}),
      }),
  })
}
