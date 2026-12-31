import type { VideoInfo } from '@marchen-dev/player-loading'
import type { ProviderMediaSource, RemoteMediaSource } from '@marchen-dev/shared/media'
import type { DB_History } from '@renderer/database/schemas/history'
import type { openRemoteSource } from '@renderer/services/media/remote-source'
import { REMOTE_LIMITS } from '@marchen-dev/shared/media/remote'
import { jotaiStore } from '@renderer/atoms/store'
import { db } from '@renderer/database/db'
import { hasRemoteImport, retainRemoteImport } from '@renderer/services/media/remote-handoff'
import { remoteImportProgressAtom } from '@renderer/services/media/remote-progress'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import SparkMD5 from 'spark-md5'

export type RangedResource = Awaited<ReturnType<typeof openRemoteSource>>

export interface RangedImportResult {
  result: 'success' | 'failed' | 'cancelled'
  durationMs: number
  fingerprint: boolean
  deferred: boolean
  receivedBytes: number
  /** 失败时的原始异常，供各来源映射自己的错误码 */
  error?: unknown
}

interface RangedImportOptions<S extends RemoteMediaSource | ProviderMediaSource> {
  open: (
    signal: AbortSignal,
    onProgress: (received: number, total: number) => void,
  ) => Promise<RangedResource>
  historyKey?: string
  playFirst: boolean
  requirePrevious?: boolean
  /** 失败时抛错且不移交租约。 */
  createSource: (
    range: RangedResource,
    matchHash: string | undefined,
    previous?: DB_History,
  ) => Promise<S>
  /** 每个来源类型各自上报结果事件 */
  report: (outcome: RangedImportResult) => void
  signal: AbortSignal
}

// 异步任务只绑定本次来源对象，不进 HISTORY，也不按 hash 跨会话复用。
const fingerprints = new WeakMap<VideoInfo['source'], Promise<string | undefined>>()
export async function waitForMatchHash(video: VideoInfo) {
  return fingerprints.get(video.source)
}

function scheduleFingerprint(
  source: RemoteMediaSource | ProviderMediaSource,
  range: RangedResource,
  signal: AbortSignal,
) {
  const task = range
    .fingerprint()
    .then(async (value) => {
      if (!value || signal.aborted || !hasRemoteImport(source)) return
      const fingerprint = {
        algorithm: 'md5-prefix-16m' as const,
        value,
        versionKey: range.versionKey,
      }
      // 保持来源对象身份，播放器已持有同一份租约；续租时也要能校验指纹。
      source.fingerprint = fingerprint
      delete source.pendingVersionKey
      try {
        await db.transaction('rw', db.history, async () => {
          if (signal.aborted) return
          // 仅补字段，不重写并发更新的进度或手动匹配，也不重建已删除的记录。
          await db.history.update(source.hash, (record) => {
            if (signal.aborted || !hasRemoteImport(source)) return
            const saved = record.source
            if (saved?.kind === source.kind && saved.size === source.size && !saved.fingerprint) {
              saved.fingerprint = fingerprint
              delete saved.pendingVersionKey
            }
          })
        })
      } catch (error) {
        console.error('保存远程视频指纹失败', error)
      }
      return value
    })
    .catch((error) => {
      if (!signal.aborted && hasRemoteImport(source))
        reportOperationalError('ipc', 'remote_fingerprint', error)
      return undefined
    })
  fingerprints.set(source, task)
}

/**
 * 网络来源共用的导入流程：开租约 → 复用指纹或读取识别前缀 → 移交租约给加载会话 → 上报。
 * HTTP 直链与媒体源条目只在「怎么开租约」「怎么构造 source」上不同。
 */
export async function importRangedVideo<S extends RemoteMediaSource | ProviderMediaSource>({
  open,
  historyKey,
  playFirst,
  requirePrevious,
  createSource,
  report,
  signal,
}: RangedImportOptions<S>): Promise<VideoInfo> {
  const lifetime = new AbortController()
  const cancel = () => lifetime.abort()
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  let range: RangedResource | undefined
  let retained = false
  const startedAt = performance.now()
  let receivedBytes = 0
  let fingerprint = false
  let deferred = false
  let succeeded = false
  let importing = true
  const progressId = crypto.randomUUID()
  let lastProgress = 0
  let failure: unknown
  jotaiStore.set(remoteImportProgressAtom, {
    id: progressId,
    stage: 'connecting',
    received: 0,
    total: 0,
  })
  try {
    range = await open(lifetime.signal, (received, total) => {
      if (
        !importing ||
        signal.aborted ||
        jotaiStore.get(remoteImportProgressAtom)?.id !== progressId
      )
        return
      receivedBytes = received
      const now = performance.now()
      if (received !== 0 && received !== total && now - lastProgress < 250) return
      lastProgress = now
      jotaiStore.set(remoteImportProgressAtom, {
        id: progressId,
        stage: 'reading',
        received,
        total,
      })
    })
    const previous = historyKey ? await db.history.get(historyKey) : undefined
    signal.throwIfAborted()
    const old = previous?.source
    // 优先播放时，即使上次还没匹配到剧集，也可以用已核实的同版本指纹重试。
    const canReuse =
      playFirst || previous?.skipDanmakuMatch || (previous?.animeId && previous.episodeId)
    let matchHash =
      canReuse &&
      (old?.kind === 'remote-url' || old?.kind === 'provider-item') &&
      old.size === range.size &&
      range.versionKey &&
      old.fingerprint?.versionKey === range.versionKey
        ? old.fingerprint.value
        : undefined
    // 旧记录可能包含进度、字幕或手动匹配，必须在恢复前核实身份。
    deferred = playFirst && !previous && !requirePrevious
    if (!matchHash && !deferred) {
      try {
        const bytes = await range.read(
          0,
          Math.min(range.size, 16 * 1024 * 1024),
          AbortSignal.any([signal, AbortSignal.timeout(REMOTE_LIMITS.fingerprintTimeout)]),
        )
        receivedBytes = bytes.byteLength
        matchHash = SparkMD5.ArrayBuffer.hash(bytes.buffer as ArrayBuffer)
      } catch {
        signal.throwIfAborted() /* 指纹缺失不阻止首次播放。 */
      }
    }
    fingerprint = Boolean(matchHash)
    const source = await createSource(range, matchHash, previous)
    signal.throwIfAborted()
    // 导入成功后生命周期转给加载会话；跳过弹幕只取消匹配，不撤销媒体租约。
    retainRemoteImport(source, {
      ...range,
      close: () => {
        lifetime.abort()
        range!.close()
      },
    })
    if (deferred) {
      if (range.versionKey) source.pendingVersionKey = range.versionKey
      scheduleFingerprint(source, range, lifetime.signal)
    }
    retained = true
    succeeded = true
    return {
      source,
      hash: source.hash,
      matchHash,
      name: source.name,
      size: source.size,
      playList: [],
    }
  } catch (error) {
    failure = error
    throw error
  } finally {
    report({
      result: signal.aborted ? 'cancelled' : succeeded ? 'success' : 'failed',
      durationMs: Math.round(performance.now() - startedAt),
      fingerprint,
      deferred,
      receivedBytes,
      error: failure,
    })
    importing = false
    if (jotaiStore.get(remoteImportProgressAtom)?.id === progressId)
      jotaiStore.set(remoteImportProgressAtom, null)
    signal.removeEventListener('abort', cancel)
    if (!retained) {
      lifetime.abort()
      range?.close()
    }
  }
}
