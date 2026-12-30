import type { DurableMediaSource } from '@marchen-dev/shared/media'
import { isStreamedKind } from '@marchen-dev/shared/media'

/**
 * 只控制本地整轨提取，桌面端远程文本按索引分段读取。
 * Jellyfin/Emby 的内嵌字幕由服务端抽取后按外挂轨道提供。
 */
export const supportsEmbeddedSubtitles = (source: DurableMediaSource) => !isStreamedKind(source)

/**
 * 用户能否用到内嵌字幕，决定字幕面板是否提示「不支持」。
 * 与本地提取策略不同：Jellyfin/Emby 虽不在本地提取，但服务端会把内嵌文字字幕作为 provider 轨道提供；
 * 桌面端 WebDAV 和远程直链的能力由字幕目录端口单独提供。
 */
export const embeddedSubtitlesAvailable = (source: DurableMediaSource) =>
  supportsEmbeddedSubtitles(source) ||
  (source.kind === 'provider-item' && source.provider !== 'webdav')
