/** 播放核心可消费的媒体来源，不携带平台释放逻辑。 */
export interface PlaybackSourceOptions {
  id: string
  title?: string
  mimeType?: string
  startTime?: number
  timeline?: {
    originalDuration: number
    offset: number
    calibrated: boolean
  }
  autoplay?: boolean
}

/** 兼容内核通过会话内资源标识解析来源，不伪造 video URL。 */
export type PlaybackSource = PlaybackSourceOptions &
  ({ engine?: 'native'; url: string } | { engine: 'compat'; resourceId: string })

export interface MediaAudioTrack {
  /** 仅本次会话确认的空音轨。 */
  empty?: boolean
  id: number
  label: string
  language: string
  codec: string | null
  channels: number
  default: boolean
}

export interface MediaPresentation {
  engine: 'native' | 'compat'
  firstFrame: boolean
  buffering: boolean
  width: number
  height: number
  /** 视频帧时间戳采样估算值，不是实时渲染 FPS。 */
  videoFrameRate?: number
  /** 最近约一秒实际解码输出速率；undefined 表示尚未采集或平台不支持。 */
  decodeFps?: number
  /** 本地播放信息面板的采样值，不参与时钟或调度。 */
  renderFps?: number
  videoOffsetMs?: number
  audioAheadMs?: number
  frameWaitP95Ms?: number
  backend: 'native' | 'webcodecs' | 'hevc-wasm' | 'unknown'
  colorOutput?: 'sdr' | 'hdr-to-sdr' | 'browser-managed'
  presenter?: 'video'
  submittedFrames?: number
  sourceTransfer?: string
  sourcePrimaries?: string
  videoCodec?: string
  fallbackReason?: string
  linearMemoryBytes?: number
  peakLinearMemoryBytes?: number
  decoderWorkerCount?: number
  renderedFrames?: number
  droppedFrames?: number
  videoQueuePeak?: number
  audioAheadPeak?: number
  decodeThreads?: number
  audioOutputChannels?: number
}

export type PlaybackErrorCode =
  'source-unavailable' | 'not-supported' | 'decode' | 'network' | 'aborted' | 'unknown'

export interface PlaybackError {
  code: PlaybackErrorCode
  message: string
  recoverable: boolean
  cause?: unknown
}

export interface PlaybackMediaSnapshot {
  currentTime: number
  duration: number
  volume: number
  muted: boolean
  rate: number
  paused: boolean
  seeking: boolean
  ended: boolean
  buffered: ReadonlyArray<readonly [start: number, end: number]>
}

export type PlaybackMediaRestoreState = Pick<
  PlaybackMediaSnapshot,
  'currentTime' | 'volume' | 'muted' | 'rate' | 'paused'
>

/** 高频消费者按需读取的媒体时钟，不产生 RxJS/React 更新。 */
export interface PlaybackClock {
  now: () => number
  snapshot: () => Readonly<PlaybackMediaSnapshot>
}

export type PlaybackState =
  | { status: 'idle' }
  | { status: 'loading'; source: PlaybackSource }
  | {
      status: 'ready'
      source: PlaybackSource
      duration: number
      currentTime: number
      rate: number
    }
  | {
      status: 'playing'
      source: PlaybackSource
      duration: number
      currentTime: number
      rate: number
    }
  | {
      status: 'paused'
      source: PlaybackSource
      duration: number
      currentTime: number
      rate: number
    }
  | {
      status: 'seeking'
      source: PlaybackSource
      duration: number
      targetTime: number
      resumeAfterSeek: boolean
      rate: number
    }
  | { status: 'ended'; source: PlaybackSource; duration: number; rate: number }
  | { status: 'error'; source?: PlaybackSource; error: PlaybackError }
