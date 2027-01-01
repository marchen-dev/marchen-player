import type { DurableMediaSource } from '@marchen-dev/shared/media'
import type { PgsSource } from '../../media/subtitles/pgs/protocol'
import { isRemoteKind } from '@marchen-dev/shared/media'
import { REMOTE_LIMITS, RemoteMediaError } from '@marchen-dev/shared/media/remote'
import { jotaiStore } from '@renderer/atoms/store'
import SparkMD5 from 'spark-md5'
import { openProviderSource } from '../../media/provider-source'
import { openRangeSource } from '../../media/range-source'
import { releaseRemoteImport, takeRemoteImport } from '../../media/remote-handoff'
import { activeRemoteLeaseAtom } from '../../media/remote-progress'
import { openRemoteSource } from '../../media/remote-source'
import { MediaSourceOwner } from '../../media/source-owner'

// Only share the exact playback object, never a URL or a provider credential.
const playing = new WeakMap<DurableMediaSource, { url: string; acquire: () => () => void }>()

/** 原生 URL 与 兼容读取描述共用一份平台授权；关闭内核不提前撤销其他消费者的租约。 */
export async function openPlaybackResource(
  source: DurableMediaSource,
  signal: AbortSignal,
  reuseImport: boolean | 'renew' | 'retry' = false,
) {
  signal.throwIfAborted()
  let release: () => void
  let url: string
  let owner: MediaSourceOwner
  let remoteLeaseId: string | null = null
  let pgsSource: PgsSource
  if (isRemoteKind(source)) {
    // 只有主播放会话可以领取导入资源，缩略图等短任务不能提前消费并释放它。
    if (reuseImport === 'renew') releaseRemoteImport(source)
    const shared = !reuseImport ? playing.get(source) : undefined
    const borrow = async (entry: NonNullable<typeof shared>) => {
      const close = entry.acquire()
      try {
        const range = await openRangeSource(`${entry.url}?aux`, signal)
        return { ...range, nativeUrl: `${entry.url}?aux`, close, versionKey: undefined }
      } catch (error) {
        close()
        throw error
      }
    }
    const range = shared
      ? await borrow(shared)
      : ((reuseImport === true ? takeRemoteImport(source, signal) : undefined) ??
        (source.kind === 'remote-url'
          ? await openRemoteSource(source.url, signal)
          : await openProviderSource(source.sourceId, source.itemRef, signal)))
    if (range.size !== source.size) {
      range.close()
      throw new RemoteMediaError('changed', '视频内容已变化，请重新打开')
    }
    if (
      reuseImport === 'renew' &&
      source.pendingVersionKey &&
      source.pendingVersionKey !== range.versionKey
    ) {
      range.close()
      throw new RemoteMediaError('changed', '视频内容已变化，请重新打开')
    }
    if (reuseImport === 'renew' && source.fingerprint) {
      try {
        const bytes = await range.read(
          0,
          Math.min(range.size, 16 * 1024 * 1024),
          AbortSignal.any([signal, AbortSignal.timeout(REMOTE_LIMITS.fingerprintTimeout)]),
        )
        signal.throwIfAborted()
        if (SparkMD5.ArrayBuffer.hash(bytes.buffer as ArrayBuffer) !== source.fingerprint.value)
          throw new RemoteMediaError('changed', '视频内容已变化，请重新打开')
      } catch (error) {
        range.close()
        throw error
      }
    }
    url = range.nativeUrl
    remoteLeaseId = new URL(url).pathname.slice(1)
    if (reuseImport) {
      const { ipcClient } = await import('@renderer/lib/client')
      try {
        await ipcClient?.player.remotePlayback({ id: remoteLeaseId })
        signal.throwIfAborted()
      } catch (error) {
        range.close()
        throw error
      }
      let refs = 1
      const drop = () => {
        if (!--refs) range.close()
      }
      const entry = {
        url,
        acquire: () => {
          refs++
          return drop
        },
      }
      playing.set(source, entry)
      const id = remoteLeaseId
      release = () => {
        if (playing.get(source) === entry) playing.delete(source)
        void ipcClient?.player.remotePlayback({ id, intent: null }).catch(() => {})
        drop()
      }
    } else release = range.close
    owner = new MediaSourceOwner({ kind: 'electron', source: range, release, remote: true })
    pgsSource = { kind: 'url', url, remote: true }
  } else if (source.kind === 'sample') {
    // 示例视频：浏览器直接按 HTTPS 地址边下边播；分段读取（缩略图、诊断等）走同一地址的 Range 请求
    // 带版本号的不可变地址：不带 If-Match，避免每段都触发一次跨境回源的预检
    const range = await openRangeSource(source.url, signal, undefined, { conditional: false })
    if (range.size !== source.size)
      throw new RemoteMediaError('changed', '示例视频内容与配置不一致')
    url = source.url
    release = () => {}
    owner = new MediaSourceOwner({ kind: 'electron', source: range, release, remote: true })
    pgsSource = { kind: 'url', url, remote: true }
  } else if (source.kind === 'web-file') {
    url = URL.createObjectURL(source.file)
    release = () => URL.revokeObjectURL(url)
    owner = new MediaSourceOwner({ kind: 'web', file: source.file })
    pgsSource = { kind: 'file', file: source.file }
  } else {
    const { ipcClient } = await import('@renderer/lib/client')
    const lease = await ipcClient?.player.createMediaLease({ path: source.path })
    if (!lease) throw new Error('本地文件访问不可用')
    url = lease.url
    release = () => {
      void ipcClient?.player.releaseMediaLease({ id: lease.id })
    }
    try {
      signal.throwIfAborted()
      const range = await openRangeSource(url, signal)
      owner = new MediaSourceOwner({ kind: 'electron', source: range, release })
    } catch (error) {
      release()
      throw error
    }
    pgsSource = { kind: 'url', url }
  }
  const activeLease = remoteLeaseId ? { id: remoteLeaseId } : null
  if (reuseImport) jotaiStore.set(activeRemoteLeaseAtom, activeLease)
  const primary = owner.acquire()
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    if (reuseImport && remoteLeaseId && jotaiStore.get(activeRemoteLeaseAtom) === activeLease)
      jotaiStore.set(activeRemoteLeaseAtom, null)
    signal.removeEventListener('abort', close)
    owner.close()
    if (source.kind === 'web-file') release()
  }
  signal.addEventListener('abort', close, { once: true })
  if (signal.aborted) {
    close()
    signal.throwIfAborted()
  }
  return {
    id: crypto.randomUUID(),
    remoteLeaseId,
    url,
    get metadata() {
      return primary.metadata
    },
    get input() {
      return primary.input
    },
    acquire: () => owner.acquire(),
    pgsSource,
    close,
  }
}
export type PlaybackResource = Awaited<ReturnType<typeof openPlaybackResource>>
