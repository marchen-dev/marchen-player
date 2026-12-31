import type { GpuAcceleration } from '@marchen-dev/shared/constants/telemetry'
import type { SubtitleFailureDetail } from '@marchen-dev/shared/media'
import type { MediaSourceErrorCode, MediaSourceKind } from '@marchen-dev/shared/media-sources'
import type { ImportedTextKind, TextDetection } from '@marchen-dev/shared/text'
import type { ApiRequestResult, ApiRouteChange } from '@renderer/request/api-route-client'
import type { UnsupportedSubtitleCode } from '@renderer/services/media/subtitles/matroska'
import type { PlayerEntry } from './entry'
import type {
  SubtitleFailureCode,
  SubtitleFailureStage,
  UnsupportedSubtitleCodec,
} from './subtitles'

export type TelemetryRuntime = 'main' | 'preload' | 'renderer'
export type TelemetryTarget = 'electron' | 'web'

export interface CommonTelemetryProperties extends Partial<PlayerEntry> {
  release: string
  dist: string
  version: string
  commit: string
  environment: 'development' | 'preview' | 'production'
  app_target: TelemetryTarget
  runtime: TelemetryRuntime
  platform: string
  arch: string
  package_type?: string
  install_id?: string
  app_session_id: string
  playback_session_id?: string
  /** 当前界面语言：zh-CN / en；开发态可能是 pseudo（伪本地化） */
  ui_language?: string
}

/**
 * complete 等弹幕就绪再播放；play_first 设置开启的优先播放；
 * play_now 设置关闭时用户在加载中点了「直接播放 / 稍后选择」，本次临时按优先播放处理
 */
export type LoadMode = 'complete' | 'play_first' | 'play_now'

/** 视频的实际来源类型，对应 HISTORY source.kind */
export type MediaKind = 'local' | 'web_file' | 'remote_url' | 'media_source' | 'sample'
/** 加载流程中可被跳过或取消的步骤；优先播放的后台阶段沿用 matching / loading_danmaku */
export type LoadingExitStep =
  'hashing' | 'matching' | 'waiting_user' | 'match_failed' | 'loading_danmaku'

export interface TelemetryEventMap {
  api_route_changed: ApiRouteChange
  api_request_completed: ApiRequestResult
  download_add_result: {
    input: 'http' | 'magnet' | 'torrent'
    stage: 'metadata' | 'create'
    result: 'success' | 'failed'
    duration_ms: number
  }
  download_state_changed: {
    kind: 'http' | 'bt'
    state: 'created' | 'completed' | 'failed' | 'selection_changed'
    selected_count: number
    total_bytes: number
    verified_bytes: number
    elapsed_ms: number
    error_code?: 'download_failed'
  }
  download_action_result: {
    kind: 'http' | 'bt'
    action: 'pause' | 'resume' | 'retry' | 'remove' | 'play' | 'open_folder' | 'selection'
    result: 'success' | 'failed'
    duration_ms: number
    delete_files?: boolean
  }
  download_progress_stalled: {
    kind: 'http' | 'bt'
    stalled_ms: number
    received_bytes: number
    verified_bytes: number
    peers: number
    hash_failures: number
  }
  remote_import_result: {
    result: 'success' | 'failed' | 'cancelled'
    duration_ms: number
    fingerprint: boolean
    fingerprint_deferred?: boolean
    restoring: boolean
    received_bytes: number
    error_code?: 'remote_import_failed'
  }
  /** 媒体源的添加、编辑与重新登录结果；地址、账号等高基数值不进属性 */
  media_source_saved: {
    provider: MediaSourceKind
    action: 'add' | 'update' | 'relogin'
    result: 'success' | 'failed'
    error_code?: MediaSourceErrorCode
  }
  media_source_browse_failed: {
    provider: MediaSourceKind
    error_code: MediaSourceErrorCode
  }
  /** 媒体源条目打开结果（租约 + 识别前缀），与 remote_import_result 同口径 */
  media_source_open_result: {
    provider: MediaSourceKind
    result: 'success' | 'failed' | 'cancelled'
    duration_ms: number
    fingerprint: boolean
    fingerprint_deferred?: boolean
    restoring: boolean
    received_bytes: number
    error_code?: MediaSourceErrorCode
  }
  app_session_started: { launch_source?: string; gpu_acceleration?: GpuAcceleration }
  app_session_ended: { duration_ms: number; reason: 'quit' | 'reload' | 'reset' | 'unknown' }
  page_viewed: { route: string; previous_route?: string }
  feature_used: { feature: string; action: string; value?: string | number | boolean }
  /** 翻译引擎与模型的一次下载结果；cancelled 包含首次确认时取消与下载中途关闭翻译 */
  danmaku_translation_assets_downloaded: {
    result: 'success' | 'failed' | 'cancelled'
    /**
     * first_enable：首次开启并确认；auto_recover：开关已开但本机资源缺失；retry：失败后手动重试；
     * preload：界面语言有对应模型，在用户开启翻译之前后台预下载
     */
    trigger: 'first_enable' | 'auto_recover' | 'retry' | 'preload'
    error_code?: string
    duration_ms: number
    /** 本次实际下载并落盘的字节数（解压后） */
    bytes: number
  }
  /** 一集弹幕全部翻译完成 */
  danmaku_translation_completed: {
    /** 需要翻译的弹幕条数（未屏蔽、含中文） */
    items: number
    /** 去重后的文本数 */
    unique_texts: number
    /** 本次实际送入引擎的文本数，其余来自会话内已有译文 */
    translated_texts: number
    duration_ms: number
    /** 加载引擎与模型的耗时 */
    engine_start_ms: number
    target: string
  }
  video_import_started: {
    operation_id: string
    source:
      | 'click'
      | 'drop'
      | 'library'
      | 'history'
      | 'association'
      | 'remote_url'
      | 'download'
      | 'media_source'
      | 'sample'
  }
  video_import_completed: {
    operation_id: string
    /** complete：等弹幕就绪再播放；play_first：先开播、后台接入弹幕 */
    load_mode: LoadMode
    duration_ms: number
    /**
     * 视频实际来自哪里，与入口 source 正交：从播放记录续播时 source 为 history，
     * 靠它区分本地文件、URL 直链和媒体源，按来源对比开播与卡顿
     */
    media_kind?: MediaKind
    container?: string
    duration_bucket?: string
    /** 停留在 hashing 步骤的耗时；远程来源需要读取识别前缀，用来区分导入慢在哪 */
    hash_ms?: number
  }
  video_import_failed: { operation_id: string; error_code: string; duration_ms: number }
  /** Web 空态点击「播放示例番剧」 */
  sample_requested: { sample_id: string }
  /**
   * 示例视频打不开：resource 为开播前核对文件（HEAD）失败，playback 为播放内核报错。
   * http_status 来自失败后补发的 HEAD 请求，用来区分 CDN 回源失败（如 522）与浏览器解码问题
   */
  sample_load_failed: {
    sample_id: string
    operation_id?: string
    stage: 'resource' | 'playback'
    error_code: string
    http_status?: number
    elapsed_ms: number
  }
  /** 示例实际观看（不含拖动与卡顿）到达里程碑；关闭页面时结束事件可能丢失，按节点上报更可靠 */
  sample_progress: {
    sample_id: string
    operation_id?: string
    milestone: '1m' | '5m' | '10m' | 'end'
    watched_ms: number
  }
  /**
   * 桌面端检查更新的结果（Windows / Linux，Mac 由 Sparkle 原生窗口处理不在此列）。
   * 主进程记录结果随更新状态推给页面上报；error_code 为 electron-updater 的 code、
   * 网络错误名（ERR_*）或 http_<状态码>
   */
  desktop_update_checked: {
    /** 最终使用的更新源：mirror（R2 镜像）或 github；fell_back 为是否从镜像回退过 */
    source: 'mirror' | 'github'
    fell_back: boolean
    trigger: 'startup' | 'manual'
    result: 'available' | 'up_to_date' | 'failed'
    duration_ms: number
    target_version?: string
    error_code?: string
  }
  /**
   * 桌面端下载更新的结果。mode 为 differential（按 blockmap 只下载变化的块）或 full；
   * fallback_reason 为尝试差分失败、退回完整下载的原因
   */
  desktop_update_downloaded: {
    source: 'mirror' | 'github'
    fell_back: boolean
    result: 'success' | 'failed'
    duration_ms: number
    target_version: string
    mode: 'differential' | 'full'
    fallback_reason?: string
    downloaded_bytes?: number
    file_size?: number
    error_code?: string
  }
  /** 更新后第一次启动（所有桌面平台）：确认安装成功 */
  desktop_update_applied: { from_version: string; to_version: string }
  /**
   * 远程通知（PostHog flag `announcement` 下发）真正出现在屏幕上。
   * 同时给这个人设 `announcement_seen_<id>`，flag 的投放条件可以据此排除已经看过的人
   */
  announcement_shown: {
    announcement_id: string
    /** 第几次显示 */
    show_count: number
    /** player：播放器内（毛玻璃）；app：其他页面 */
    surface: 'player' | 'app'
    $set: Record<string, boolean>
  }
  /** 点了通知的按钮或引导文字 */
  announcement_clicked: {
    announcement_id: string
    element: 'action' | 'hint'
    target_type: 'url' | 'settings'
  }
  /** 点了关闭 */
  announcement_dismissed: { announcement_id: string }
  /** 看过示例后，同一次打开页面内导入了自己的视频 */
  sample_converted: { sample_id: string; watched_ms: number; source: string }
  danmaku_match_completed: {
    operation_id: string
    load_mode: LoadMode
    /**
     * unmatched：无精确结果且未选择；failed：匹配接口失败后开播（仅 play_first / play_now 产生）。
     * none 是旧客户端的「跳过弹幕」，直接播放改为后台加载后不再产生
     */
    result: 'automatic' | 'manual' | 'none' | 'cancelled' | 'unmatched' | 'failed'
    duration_ms: number
    comment_count?: number
    /**
     * load_mode 为 play_now 时是用户点击直接播放所处的步骤，result 为后台最终结果；
     * cancelled 时是被切走的步骤；旧客户端仅随 result=none（跳过弹幕）出现。
     * matching 多为等不及，waiting_user 多为候选不合适，match_failed 为接口失败后放弃
     */
    skip_from_step?: LoadingExitStep
    /** 出现过非精确匹配候选时的候选数；0 通常说明弹弹play 不认识这个视频 */
    candidate_count?: number
    /** 弹幕匹配的来源：auto 自动匹配、history 播放记录、manual 用户选择 */
    match_origin?: 'auto' | 'history' | 'manual' | 'sample'
    /** 以下为各步骤停留耗时，用来把接口耗时与用户犹豫时间分开；未经过该步骤时不出现 */
    matching_ms?: number
    user_wait_ms?: number
    danmaku_load_ms?: number
  }
  /** 加载流程进入可播放状态；优先播放模式下早于 danmaku_match_completed */
  playback_ready: {
    operation_id: string
    load_mode: LoadMode
    duration_ms: number
    has_danmaku: boolean
  }
  media_prepare_completed: {
    operation_id: string
    attempt_id: string
    reason: string
    duration_ms: number
    engine?: 'native' | 'compat'
    backend?: string
    container?: string
    video_codec?: string
    audio_codec?: string
  }
  playback_engine_changed: {
    operation_id: string
    attempt_id?: string
    from?: 'native' | 'compat'
    to: 'native' | 'compat'
    trigger: 'settings' | 'automatic' | 'retry' | 'restore' | 'audio-track'
    result: 'success' | 'failed' | 'cancelled'
    requested_preference?: 'auto' | 'native' | 'compat'
    committed_preference: 'auto' | 'native' | 'compat'
  }
  playback_seek_completed: {
    operation_id: string
    attempt_id?: string
    engine?: 'native' | 'compat'
    target_time: number
    seek_distance_s?: number
    source_type?: MediaSourceKind | 'remote-url' | 'electron-file' | 'web-file' | 'sample'
    target_buffered?: boolean
    duration_ms: number
    result: 'success' | 'failed' | 'cancelled'
  }
  playback_started: {
    operation_id: string
    attempt_id: string
    engine?: 'native' | 'compat'
    backend?: string
    time_to_first_frame_ms: number
  }
  playback_stalled: {
    operation_id: string
    stall_count: number
    stall_duration_ms: number
    recovered: boolean
  }
  playback_ended: {
    operation_id: string
    reason: 'ended' | 'user_exit' | 'source_changed' | 'cancelled'
    watched_ms: number
    stall_count: number
    stall_duration_ms: number
    rendered_frames?: number
    dropped_frames?: number
    linear_memory_peak_bytes?: number
    video_queue_peak?: number
    audio_ahead_peak_s?: number
  }
  subtitle_remote_text_session: {
    source_type: 'webdav' | 'remote-url'
    codec: UnsupportedSubtitleCodec
    first_cue_ms?: number
    read_bytes: number
    range_retries: number
    window_retries: number
    interruptions: number
    recoveries: number
    cue_count: number
  }
  audio_downmix_session: {
    codec: string
    input_channels: number
    sample_frames: number
    limited_frames: number
  }
  import_text_decoded: TextDetection & { kind: ImportedTextKind }
  subtitle_failed: {
    stage: SubtitleFailureStage
    error_code: string
    reason: SubtitleFailureCode
    /** 原因下的细分抛出点，目前只有内嵌字幕块错误会带 */
    detail?: SubtitleFailureDetail
    /** 失败内嵌轨的 codec（枚举化），外挂字幕与打开阶段失败不带 */
    codec?: UnsupportedSubtitleCodec
  }
  /** 位图字幕（PGS）会话结果：关闭字幕或结束播放时记一次，用于观察首帧耗时、读取量与降级 */
  subtitle_bitmap_session: {
    codec: 'pgs'
    /** index：按字幕 Cues 定位；scan：缺少字幕索引，借视频索引有限扫描 */
    mode: 'index' | 'scan'
    hdr: boolean
    engine?: 'native' | 'compat'
    /** 从打开会话到第一次送出有内容的位图；整段都没有显示过字幕时缺省 */
    first_bitmap_ms?: number
    read_bytes?: number
    max_backtrack?: number
    block_failures?: number
    decode_failures?: number
    /** Worker 未在关闭时限内回报统计（已失败或卡住），上面的统计字段缺省 */
    stats_missing: boolean
  }
  /** 内嵌字幕轨能力边界统计：同一媒体同一轨道每次会话只记一次，不是故障 */
  subtitle_track_unsupported: {
    codec: UnsupportedSubtitleCodec
    reason: UnsupportedSubtitleCode
    container: 'mkv' | 'mk3d' | 'webm' | 'other'
  }
  playback_failed: {
    operation_id: string
    attempt_id?: string
    engine?: 'native' | 'compat'
    error_code: string
  }
}

export type TelemetryEventName = keyof TelemetryEventMap

export interface TelemetryIdentity {
  installId: string
  appSessionId: string
}

export interface ErrorContext {
  handled?: boolean
  mechanism?: string
  level?: 'warning' | 'error' | 'fatal'
  errorCode?: string
  fingerprint?: string[]
  /** 仅放稳定的低基数枚举值，便于在 Sentry 中按维度筛选 */
  tags?: Record<string, string>
  contexts?: Record<string, unknown>
}

export interface TelemetryBreadcrumb {
  category: string
  message: string
  level?: 'debug' | 'info' | 'warning' | 'error'
  data?: Record<string, unknown>
}

export interface TelemetryLog {
  level: 'debug' | 'info' | 'warning' | 'error'
  message: string
  data?: Record<string, unknown>
}

export interface TelemetrySpan {
  name: string
  op: string
  attributes?: Record<string, string | number | boolean>
}

export interface TelemetryClient {
  identify: (identity: TelemetryIdentity) => void
  capture: <E extends TelemetryEventName>(
    name: E,
    properties: TelemetryEventMap[E] & CommonTelemetryProperties,
  ) => void
  captureException: (error: unknown, context?: ErrorContext) => string | undefined
  log: (entry: TelemetryLog) => void
  addBreadcrumb: (breadcrumb: TelemetryBreadcrumb) => void
  startSpan: <T>(span: TelemetrySpan, run: () => T | Promise<T>) => T | Promise<T>
  flush: () => Promise<void>
  reset: () => Promise<void>
}
