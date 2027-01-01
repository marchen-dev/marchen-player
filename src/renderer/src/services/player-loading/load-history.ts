import type { DB_History } from '@renderer/database/schemas/history'
import type { PlayerLoadingService } from '@renderer/services/player-loading'
import type { VideoImportSource } from '@renderer/services/telemetry/player-loading-observer'
import { calculateFileHash } from '@marchen-dev/shared/lib/calc-file-hash'
import { VIDEO_FILE_ACCEPT } from '@marchen-dev/shared/media'
import { MediaSourceError } from '@marchen-dev/shared/media-sources'
import { db } from '@renderer/database/db'
import { isWeb } from '@renderer/lib/utils'
import { markNextPlayerImportSource } from '@renderer/services/telemetry/player-loading-observer'

export type HistoricalVideoLoadResult =
  | { status: 'loaded'; path: string }
  | { status: 'cancelled' }
  | { status: 'missing-record' }
  | { status: 'missing-path' }
  | { status: 'error'; error: unknown }

interface HistoryReader {
  get: (hash: string) => PromiseLike<DB_History | undefined>
}

interface HistoricalVideoLoaderDeps {
  isCurrent?: () => boolean
  startFromBeginning?: boolean
  history?: HistoryReader
  service: Pick<PlayerLoadingService, 'loadFromPath'> &
    Partial<Pick<PlayerLoadingService, 'loadFromFile' | 'loadFromUrl' | 'loadFromProvider'>>
  selectFile?: () => Promise<File | null>
  /** 媒体源是否仍存在；默认经 IPC 查询，测试可替换 */
  hasMediaSource?: (sourceId: string) => Promise<boolean>
  /** 续播入口，用于区分导入漏斗来源；默认按影视库记 */
  importSource?: HistoricalImportSource
}

/** 可以触发历史续播的入口：影视库、播放记录弹窗 */
export type HistoricalImportSource = Extract<VideoImportSource, 'library' | 'history'>

const HISTORICAL_IMPORT_SOURCES: readonly HistoricalImportSource[] = ['library', 'history']

/** 路由 state 来自运行时，不能直接信任类型；不认识的值一律回退到影视库 */
export function parseHistoricalImportSource(value: unknown): HistoricalImportSource {
  return HISTORICAL_IMPORT_SOURCES.includes(value as HistoricalImportSource)
    ? (value as HistoricalImportSource)
    : 'library'
}

/**
 * 播放记录弹窗和 library 路由共同使用的历史加载入口。
 * 这里只恢复已授权来源，实际 hash、匹配和进度恢复仍由统一加载/播放链路负责。
 */
export async function loadHistoricalVideo(
  hash: string,
  {
    isCurrent = () => true,
    history = db.history,
    service,
    selectFile = selectHistoricalFile,
    hasMediaSource = mediaSourceExists,
    importSource = 'library',
    startFromBeginning = false,
  }: HistoricalVideoLoaderDeps,
): Promise<HistoricalVideoLoadResult> {
  try {
    const restart: [] | [true] = startFromBeginning ? [true] : []
    const record = await history.get(hash)
    if (!isCurrent()) return { status: 'cancelled' }
    if (!record) return { status: 'missing-record' }
    if (record.source?.kind === 'remote-url') {
      if (isWeb) throw new Error('网页版不支持远程视频，请使用桌面版')
      if (!service.loadFromUrl) throw new Error('当前加载器不支持网络视频')
      markNextPlayerImportSource(importSource)
      service.loadFromUrl(record.source.url, hash, ...restart)
      return { status: 'loaded', path: record.source.name }
    }
    if (record.source?.kind === 'provider-item') {
      if (isWeb) throw new Error('网页版不支持媒体源，请使用桌面版')
      if (!service.loadFromProvider) throw new Error('当前加载器不支持媒体源')
      // 来源已被移除时立即提示，不进入加载流程；离线、登录失效由加载链路给出对应提示
      if (!(await hasMediaSource(record.source.sourceId)))
        throw new MediaSourceError('source_removed')
      if (!isCurrent()) return { status: 'cancelled' }
      markNextPlayerImportSource(importSource)
      service.loadFromProvider(record.source.sourceId, record.source.itemRef, ...restart)
      return { status: 'loaded', path: record.source.name }
    }
    if (record.source?.kind === 'web-file') {
      let file: File | null = null
      try {
        file = (await record.source.handle?.getFile()) ?? null
      } catch {
        /* 授权失效后重新选择。 */
      }
      if (!isCurrent()) return { status: 'cancelled' }
      if (!file) file = await selectFile()
      if (!file || !isCurrent()) return { status: 'cancelled' }
      if (file.size !== record.source.size || (await calculateFileHash(file)) !== hash)
        throw new Error('选择的文件与播放记录不一致')
      if (!service.loadFromFile) throw new Error('当前加载器不支持 Web 文件')
      if (!isCurrent()) return { status: 'cancelled' }
      markNextPlayerImportSource(importSource)
      service.loadFromFile(file)
      return { status: 'loaded', path: file.name }
    }
    const path = record.source?.kind === 'electron-file' ? record.source.path : undefined
    if (!path?.trim()) return { status: 'missing-path' }

    markNextPlayerImportSource(importSource)
    service.loadFromPath(path, ...restart)
    return { status: 'loaded', path }
  } catch (error) {
    if (!isCurrent()) return { status: 'cancelled' }
    return { status: 'error', error }
  }
}

async function mediaSourceExists(sourceId: string) {
  const { ipcClient } = await import('@renderer/lib/client')
  const result = await ipcClient?.mediaSources.list()
  // 列表读取失败时不拦截，交给加载链路给出具体错误
  return !result?.ok || result.value.some((source) => source.id === sourceId)
}

function selectHistoricalFile() {
  return new Promise<File | null>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = VIDEO_FILE_ACCEPT
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.click()
  })
}
