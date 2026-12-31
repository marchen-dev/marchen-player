import type { CommentModel, CommentsData, DanmakuEntry } from '@marchen-dev/shared/danmaku'

/**
 * @marchen-dev/player-loading 类型定义
 *
 * 定义了加载流程的状态机、命令和 Port 接口。
 * Port 接口实现依赖反转：核心逻辑不依赖具体实现（API、数据库、IPC 等）。
 */

// ============================================================
// 基础数据类型
// ============================================================

import type { DurableMediaSource, PersistentMediaSource } from '@marchen-dev/shared/media'
export type { CommentModel, CommentsData, DanmakuEntry } from '@marchen-dev/shared/danmaku'

/** 视频信息（导入后获得） */
export interface VideoInfo {
  /** 仅本次打开时忽略历史进度，不写入持久化来源。 */
  startFromBeginning?: boolean
  source: DurableMediaSource
  matchHash?: string
  hash: string
  size: number
  name: string
  playList: PlayListItem[]
}

export interface PlayListItem {
  path: string
  fileHash?: string
  name: string
}

/** 匹配结果 */
export interface MatchResult {
  isMatched: boolean
  matches: MatchedVideo[]
}

/** 匹配到的动漫信息 */
export interface MatchedVideo {
  episodeId: number
  animeTitle: string
  episodeTitle: string
  animeId: number
}

/** 历史记录条目 */
export interface HistoryEntry {
  /** 用户在弹幕选择弹窗明确选择直接播放，仅对该视频生效。 */
  skipDanmakuMatch?: boolean
  hash: string
  source?: PersistentMediaSource
  episodeId?: number
  animeId?: number
  animeTitle?: string
  episodeTitle?: string
  danmaku?: DanmakuEntry[]
  newBangumi?: boolean
  [key: string]: unknown
}

/**
 * 媒体来源在加载时写入一次，后续弹幕更新不重写来源。
 * 示例视频不进入 HISTORY，没有可持久化的来源；所有历史写入都在操作边界按示例 hash 跳过（见 operation.ts）。
 */
export const getPersistentMediaSource = (video: VideoInfo): PersistentMediaSource | undefined =>
  video.source.kind === 'sample'
    ? undefined
    : video.source.kind === 'remote-url' || video.source.kind === 'provider-item'
      ? video.source
      : video.source.kind === 'web-file'
        ? {
            kind: 'web-file',
            name: video.name,
            size: video.size,
            lastModified: video.source.file.lastModified,
          }
        : { kind: 'electron-file', path: video.source.path, name: video.name, size: video.size }

// ============================================================
// 状态机：LoadingState（discriminated union）
// ============================================================

/** 加载流程的所有可能状态 */
export type LoadingState =
  | IdleState
  | ImportingState
  | HashingState
  | MatchingState
  | MatchFailedState
  | WaitingUserState
  | LoadingDanmakuState
  | ReadyState
  | ReloadingState
  | ErrorState

export interface IdleState {
  step: 'idle'
}

export interface ImportingState {
  step: 'importing'
}

export interface HashingState {
  step: 'hashing'
  video: Partial<VideoInfo>
}

export interface MatchingState {
  step: 'matching'
  video: VideoInfo
}

export interface WaitingUserState {
  step: 'waiting_user'
  video: VideoInfo
  matchData: MatchResult
}

/** 在线匹配失败仍保留已经导入的视频，允许直接播放或原地重试。 */
export interface MatchFailedState {
  step: 'match_failed'
  video: VideoInfo
  error: { message: string }
}

/** 匹配来源；sample 表示示例视频按预设剧集加载，不经过匹配 */
export type MatchOrigin = 'auto' | 'history' | 'manual' | 'sample'

/** 仅用于本次加载的反馈，不写入历史记录。 */
interface MatchFeedback {
  matchOrigin?: MatchOrigin
  danmakuLoadFailed?: boolean
  /** unmatched：优先播放（含手动提前开播）后没有精确匹配结果 */
  danmakuStatus?: 'loaded' | 'failed' | 'unmatched'
  /** 恢复失败不能覆盖当前匹配；保留本次目标供再次重试。 */
  recovery?: { target: MatchedVideo; message?: string }
}

/** 优先播放阶段：视频已开播，匹配或在线弹幕仍在后台进行 */
export type BackgroundPhase = 'matching' | 'loading_danmaku'

/** 用户在加载过程中点击「直接播放」时所处的步骤 */
export type PlayNowStep = 'matching' | 'loading_danmaku' | 'waiting_user' | 'match_failed'

/**
 * 优先播放模式附加在可播放状态上的后台信息。
 * 不新增 step：媒体会话、弹幕上下文和控制栏都以 ready/reloading 判断可播放，
 * 后台阶段一旦离开 ready 就会拆掉正在播放的视频。
 */
interface PlayFirstFeedback {
  /** 存在即表示后台仍在进行；用来区分「正在匹配」与「确认未匹配」（两者 episodeId 都为 0） */
  background?: { phase: BackgroundPhase }
  /** 后台匹配的非精确候选，只保存在内存，供手动匹配弹窗展示 */
  matchCandidates?: MatchResult
  /** 后台匹配接口失败，允许在播放中原地重试匹配 */
  matchError?: { message: string }
  /**
   * 用户在加载中手动提前开播时所处的步骤，供界面与遥测区分「设置开启的优先播放」。
   * 用户重新发起匹配（重试 / 重新匹配）后清除，之后的结果按正常流程反馈。
   */
  playNowFrom?: PlayNowStep
}

export interface LoadingDanmakuState extends MatchFeedback {
  step: 'loading_danmaku'
  video: VideoInfo
  match: MatchedVideo
}

export interface ReadyState extends MatchFeedback, PlayFirstFeedback {
  step: 'ready'
  video: VideoInfo
  match: MatchedVideo
  danmaku: DanmakuEntry[]
  mergedComments: CommentModel[]
}

export interface ReloadingState extends MatchFeedback, PlayFirstFeedback {
  step: 'reloading'
  video: VideoInfo
  match: MatchedVideo
  danmaku: DanmakuEntry[]
  mergedComments: CommentModel[]
}

export interface ErrorState {
  step: 'error'
  /** code 来自错误对象上的稳定错误码（如媒体源的 MediaSourceErrorCode），界面据此给出具体原因与操作 */
  error: { message: string; previousStep: string; code?: string }
  remoteRequest?: { url: string; recordId?: string }
  /** 媒体源条目打开失败时保留请求，供界面重试 */
  providerRequest?: { sourceId: string; itemRef: string; startFromBeginning?: boolean }
  /** 本地文件打开失败时保留文件名与路径（拖入的 File 没有路径），供界面指明是哪个文件 */
  localRequest?: LocalRequest
}

export interface LocalRequest {
  name: string
  path?: string
}

// ============================================================
// 步骤名称（用于 UI 渲染 stepper）
// ============================================================

export type StepName = LoadingState['step']

/** stepper UI 显示的步骤（不含 idle/reloading/error） */
export const VISIBLE_STEPS = [
  'importing',
  'hashing',
  'matching',
  'loading_danmaku',
  'ready',
] as const

// ============================================================
// Command：所有操作通过 command 触发
// ============================================================

export type Command =
  | { type: 'loadFromFile'; file: File }
  | { type: 'loadFromPath'; path: string; startFromBeginning?: boolean }
  | { type: 'loadFromUrl'; url: string; recordId?: string; startFromBeginning?: boolean }
  /** 媒体源（WebDAV / Jellyfin / Emby）条目，地址与凭证由平台层解析 */
  | { type: 'loadFromProvider'; sourceId: string; itemRef: string; startFromBeginning?: boolean }
  /** 示例视频：来源与剧集都由宿主预设，跳过识别与匹配，直接加载这一集的弹幕 */
  | { type: 'loadSample'; video: VideoInfo; match: MatchedVideo }
  | { type: 'selectMatch'; match: MatchedVideo }
  /** 加载中提前开播：本地数据先开播，未完成的匹配与弹幕转入后台 */
  | { type: 'playNow'; remember?: boolean }
  | { type: 'retryMatch' }
  | { type: 'manualMatch' }
  | { type: 'retryDanmaku' }
  | { type: 'rematch'; match: MatchedVideo }
  | { type: 'addLocalDanmaku'; data: DanmakuEntry }
  | { type: 'cancel' }

// ============================================================
// Pipeline 内部事件（状态转换的触发器）
// ============================================================

export type PipelineEvent =
  | { type: 'started' }
  | { type: 'imported'; video: Partial<VideoInfo> }
  | { type: 'hashed'; video: VideoInfo }
  | { type: 'matched'; match: MatchedVideo; matchOrigin?: MatchFeedback['matchOrigin'] }
  | { type: 'waitingUser'; matchData: MatchResult; video: VideoInfo }
  | { type: 'matchFailed'; video: VideoInfo; message: string }
  | {
      type: 'danmakuLoaded'
      danmaku: DanmakuEntry[]
      mergedComments: CommentModel[]
      danmakuLoadFailed?: boolean
    }
  | {
      type: 'importedDanmakuReady'
      video: VideoInfo
      danmaku: DanmakuEntry[]
      mergedComments: CommentModel[]
    }
  | { type: 'ready' }
  /**
   * 手动提前开播：按点击时的步骤带上已有信息。
   * background 存在时后台继续；candidates / matchError 表示开播即为未匹配或匹配失败。
   */
  | {
      type: 'playNowReady'
      from: PlayNowStep
      video: VideoInfo
      match: MatchedVideo
      matchOrigin?: MatchFeedback['matchOrigin']
      danmaku: DanmakuEntry[]
      mergedComments: CommentModel[]
      background?: BackgroundPhase
      candidates?: MatchResult
      matchError?: { message: string }
    }
  /** 优先播放：本地数据就绪即开播，background 存在时后台继续匹配或加载弹幕 */
  | {
      type: 'playFirstReady'
      video: VideoInfo
      match: MatchedVideo
      matchOrigin?: MatchFeedback['matchOrigin']
      danmaku: DanmakuEntry[]
      mergedComments: CommentModel[]
      background?: BackgroundPhase
    }
  /** 播放中重新开始后台阶段（例如匹配失败后重试） */
  | { type: 'backgroundStarted'; phase: BackgroundPhase }
  | { type: 'backgroundPhase'; phase: BackgroundPhase }
  /** 后台匹配与弹幕一起提交；danmakuLoadFailed 表示弹幕请求失败、沿用已有弹幕 */
  | {
      type: 'backgroundSettled'
      match: MatchedVideo
      matchOrigin?: MatchFeedback['matchOrigin']
      danmaku: DanmakuEntry[]
      mergedComments: CommentModel[]
      danmakuLoadFailed: boolean
    }
  | { type: 'backgroundUnmatched'; candidates: MatchResult }
  | { type: 'backgroundMatchFailed'; message: string }
  | { type: 'reloading'; target?: MatchedVideo }
  | { type: 'reloadFailed'; target: MatchedVideo; message: string }
  | {
      type: 'reloaded'
      match: MatchedVideo
      danmaku: DanmakuEntry[]
      mergedComments: CommentModel[]
    }
  | {
      type: 'error'
      message: string
      previousStep: string
      code?: string
      remoteRequest?: { url: string; recordId?: string }
      providerRequest?: { sourceId: string; itemRef: string; startFromBeginning?: boolean }
      localRequest?: LocalRequest
    }
  | { type: 'cancelled' }

// ============================================================
// Port 接口：依赖反转，核心逻辑通过接口与外部交互
// ============================================================

/** 弹幕 API 接口 */
export interface DanmakuAPI {
  /** 通过文件 hash/size/name 匹配动漫 */
  match: (
    params: { hash: string; size: number; name: string },
    signal?: AbortSignal,
  ) => Promise<MatchResult>
  /** 获取弹幕（withRelated=true 包含第三方源） */
  getDanmu: (
    episodeId: number,
    opts: { withRelated: boolean; signal?: AbortSignal; sampleSnapshot?: boolean },
  ) => Promise<CommentsData>
}

/** 弹幕缓存接口 */
export interface DanmakuCache {
  /** 用户来源提交必须可回滚；守卫在事务内检查，错误向调用方传播。 */
  commit?: (hash: string, data: DanmakuEntry[], isCurrent: () => boolean) => Promise<void>
  /** 获取缓存的弹幕数据 */
  get: (hash: string) => Promise<DanmakuEntry[] | null>
  /** 写入弹幕缓存 */
  set: (hash: string, data: DanmakuEntry[]) => Promise<void>
  /** 清空指定视频的弹幕缓存 */
  clear: (hash: string) => Promise<void>
  /** 判断缓存是否过期（新番返回 true） */
  isStale: (hash: string) => Promise<boolean>
}

/** 视频导入器接口（Electron/Web 各有实现） */
export interface VideoImporter {
  /** 释放加载会话持有的临时导入资源引用；播放层独立管理自己的引用。 */
  releaseImportedVideo?: (video: VideoInfo) => void
  /** 首次远程播放只在后台匹配阶段等待识别前缀。 */
  waitForMatchHash?: (video: VideoInfo) => Promise<string | undefined>
  importFromUrl?: (
    url: string,
    recordId?: string,
    signal?: AbortSignal,
    playFirst?: boolean,
  ) => Promise<VideoInfo>
  importFromProvider?: (
    sourceId: string,
    itemRef: string,
    signal?: AbortSignal,
    playFirst?: boolean,
  ) => Promise<VideoInfo>
  /** 从 File 对象导入（拖拽/点击选择） */
  importFromFile: (file: File) => Promise<VideoInfo>
  /** 从文件路径导入（IPC/历史记录） */
  importFromPath: (path: string) => Promise<VideoInfo>
}

/** 历史记录存储接口 */
export interface HistoryStore {
  /** 保存/更新历史记录 */
  save: (entry: HistoryEntry, isCurrent?: () => boolean) => Promise<void>
  /** 读取历史记录 */
  get: (hash: string) => Promise<HistoryEntry | null>
}

// ============================================================
// Service 构造参数
// ============================================================

/** 加载策略接口：由宿主提供用户偏好，包内不依赖任何状态管理库 */
export interface LoadingPolicy {
  /** 是否先开播再在后台匹配和加载弹幕；每次加载开始时读取一次 */
  playFirst: () => boolean
}

/** PlayerLoadingService 的依赖注入参数 */
export interface ServiceDeps {
  api: DanmakuAPI
  cache: DanmakuCache
  importer: VideoImporter
  history: HistoryStore
  /** 未提供时等同于关闭优先播放，保持先加载弹幕再播放 */
  policy?: LoadingPolicy
}
