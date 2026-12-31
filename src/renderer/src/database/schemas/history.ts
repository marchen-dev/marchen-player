import type { DanmakuEntry } from '@marchen-dev/shared/danmaku'
import type { ProviderMediaSource, RemoteMediaSource } from '@marchen-dev/shared/media'
import type { MediaAudioTrack } from '@renderer/features/player/session/types'

export interface DB_History {
  /** 用户在弹幕选择弹窗明确选择直接播放，仅对该视频生效。 */
  skipDanmakuMatch?: boolean
  /** 只隐藏未匹配提示，不跳过后台匹配。 */
  unmatchedNoticeDismissed?: boolean
  audioTrack?: MediaAudioTrack
  hash: string
  source?:
    | RemoteMediaSource
    | ProviderMediaSource
    | {
        kind: 'web-file'
        name: string
        size: number
        lastModified?: number
        handle?: FileSystemFileHandle
      }
    | { kind: 'electron-file'; path: string; name: string; size: number }
  animeId?: number
  episodeId?: number
  animeTitle?: string
  episodeTitle?: string
  progress: number
  duration: number
  cover?: string
  thumbnail?: string
  danmaku?: DB_Danmaku[]
  newBangumi?: boolean
  subtitles?: DB_Subtitles
  updatedAt: string
}

interface DB_Subtitles {
  defaultId: number
  timeOffset?: number

  tags: Array<{
    id: number
    path?: string
    content?: string
    origin?: 'embedded' | 'external'
    embedded?: { number: number; uid: string; codec: string }
    title: string
    language?: string
  }>
}

export type DB_Danmaku = DanmakuEntry
