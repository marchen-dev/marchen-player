/** 能跨播放会话保持稳定的媒体身份。 */
export interface DurableMediaIdentity {
  hash: string
  name: string
  size: number
}

/** Electron 持久化原始路径；播放 URL 由 source lifecycle 临时生成。 */
export interface ElectronDurableMediaSource extends DurableMediaIdentity {
  kind: 'electron-file'
  path: string
}

/** Web File 只在当前页面存活，不能写入 HISTORY 或通过 IPC 传递。 */
export interface WebDurableMediaSource extends DurableMediaIdentity {
  kind: 'web-file'
  file: File
}

interface RemoteFingerprint {
  algorithm: 'md5-prefix-16m'
  value: string
  /** 仅在成功计算指纹时绑定上游资源版本。旧记录下次读取时补充。 */
  versionKey?: string
}

/** 记录键与内容指纹分离，地址中的签名只用于访问。 */
export interface RemoteMediaSource extends DurableMediaIdentity {
  kind: 'remote-url'
  url: string
  /** 前缀未读完就退出时，仅同一强版本可认定为同一文件。 */
  pendingVersionKey?: string
  fingerprint?: RemoteFingerprint
}

/**
 * 媒体源（WebDAV / Jellyfin / Emby）中的条目。身份由「来源 + 条目引用」决定，
 * 播放地址和凭证每次打开时由主进程重新解析，不进入持久化层。
 */
export interface ProviderMediaSource extends DurableMediaIdentity {
  kind: 'provider-item'
  sourceId: string
  provider: 'webdav' | 'jellyfin' | 'emby'
  /** WebDAV 为相对根地址的解码路径，Jellyfin/Emby 为 ItemId */
  itemRef: string
  /** 前缀未读完就退出时，仅同一强版本可认定为同一文件。 */
  pendingVersionKey?: string
  fingerprint?: RemoteFingerprint
}

/**
 * Web 端的示例视频：浏览器直接按 HTTPS 地址边下边播，不经过主进程租约。
 * 只在本次播放中存在，不写入 HISTORY；hash 是固定的示例标识（见 sampleHash），不是内容指纹。
 */
export interface SampleMediaSource extends DurableMediaIdentity {
  kind: 'sample'
  sampleId: string
  url: string
}

export type DurableMediaSource =
  | ElectronDurableMediaSource
  | WebDurableMediaSource
  | RemoteMediaSource
  | ProviderMediaSource
  | SampleMediaSource
export type SerializableDurableMediaSource =
  ElectronDurableMediaSource | RemoteMediaSource | ProviderMediaSource

export const PROVIDER_HISTORY_PREFIX = 'provider:'

/**
 * provider 条目的 HISTORY 主键是确定性的：同一条目再次打开时直接命中原记录，
 * 浏览列表也能用 bulkGet 批量查进度，不需要额外索引。
 */
export const providerHistoryKey = (sourceId: string, itemRef: string): string =>
  `${PROVIDER_HISTORY_PREFIX}${sourceId}:${encodeURIComponent(itemRef)}`

/** 示例视频的 hash 前缀：所有持久化写入都按它跳过 */
export const SAMPLE_HASH_PREFIX = 'sample:'

export const sampleHash = (sampleId: string, version: string): string =>
  `${SAMPLE_HASH_PREFIX}${version}:${sampleId}`

export const isSampleHash = (hash: string | undefined | null): boolean =>
  Boolean(hash?.startsWith(SAMPLE_HASH_PREFIX))

export const isSampleKind = (
  source: { kind: string } | undefined | null,
): source is SampleMediaSource => source?.kind === 'sample'

/**
 * 播放时经网络按需读取的来源（含示例视频）：首帧超时、内嵌字幕扫描、播放列表等播放策略按它区分。
 * 需要主进程租约的判断仍用 isRemoteKind，示例视频不走主进程。
 */
export const isStreamedKind = (
  source: { kind: string } | undefined | null,
): source is RemoteMediaSource | ProviderMediaSource | SampleMediaSource =>
  isRemoteKind(source) || isSampleKind(source)

/** 需要经网络按需读取的来源；内嵌字幕提取、前缀复用等策略对两者一致。 */
export const isRemoteKind = (
  source: { kind: string } | undefined | null,
): source is RemoteMediaSource | ProviderMediaSource =>
  source?.kind === 'remote-url' || source?.kind === 'provider-item'

/** HISTORY 中只保存来源元信息；File 与临时播放 URL 不进入持久化层。 */
export type PersistentMediaSource =
  | RemoteMediaSource
  | ProviderMediaSource
  | { kind: 'electron-file'; path: string; name: string; size: number }
  | { kind: 'web-file'; name: string; size: number; lastModified?: number }
