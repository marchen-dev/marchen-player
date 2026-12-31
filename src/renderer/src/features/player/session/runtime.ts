import type { AudioTrack, MediaInfo, Player, PlayerSnapshot } from '@marchen-dev/player'
import type {
  MediaAudioTrack,
  MediaPresentation,
  PlaybackClock,
  PlaybackError,
  PlaybackSource,
  PlaybackState,
} from '@renderer/features/player/session/types'
import { defaultAudioTrackLabel } from '@renderer/services/player-runtime/audio-track-label'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { recordPlayerAction } from '@renderer/services/telemetry/player-actions'

export type PlayerRuntimeDisposePhase = 'ui-frame' | 'danmaku' | 'subtitle' | 'observer'
export type PlayerRuntimeDisposer = () => void
export type PlayerRuntimeCommands = PlayerRuntime['commands']

export function appTrack(track: AudioTrack, index: number): MediaAudioTrack {
  return {
    ...(track.empty && { empty: true }),
    id: Number(track.id.replace(/^audio-/, '')),
    label: track.name || defaultAudioTrackLabel(track.number ?? index + 1),
    language: track.language,
    codec: track.codec,
    default: track.default,
    channels: track.channels ?? 0,
  }
}
export function wantsPlayback(snapshot: PlayerSnapshot) {
  return snapshot.playbackIntent ? snapshot.playbackIntent === 'play' : !snapshot.paused
}

export function commandError(error: unknown) {
  if (
    error instanceof Error &&
    (error.name === 'AbortError' || ('code' in error && error.code === 'closed'))
  )
    return
  reportOperationalError('player', 'playback_command', error)
}

/** 应用只投影视图状态。播放时钟、定位及切核全部由 SDK 驱动。 */
export class PlayerRuntime {
  private listeners = new Set<() => void>()
  private disposers: Record<PlayerRuntimeDisposePhase, Set<() => void>> = {
    'ui-frame': new Set(),
    danmaku: new Set(),
    subtitle: new Set(),
    observer: new Set(),
  }
  private destroyed = false
  private pendingAutoplay = false
  private playbackRequest = 0
  private unsubscribe: () => void
  private current: PlaybackState = { status: 'idle' }
  private last: PlayerSnapshot
  private info?: MediaInfo
  private failure?: PlaybackError
  private source: PlaybackSource
  onSelect?: (id: number) => Promise<void>
  constructor(
    readonly player: Player,
    readonly logicalId: string,
    title: string,
  ) {
    this.source = { id: logicalId, title, url: '' }
    this.last = player.getSnapshot()
    this.current = { status: 'loading', source: this.source }
    const off = player.subscribe(() => this.sync())
    const ready = player.on('ready', (e) => this.describe(e.info))
    const change = player.on('enginechange', (e) => this.describe(e.info))
    const decoder = player.on('decoderchange', (e) => this.describe(e.info))
    this.unsubscribe = () => {
      off()
      ready()
      change()
      decoder()
    }
  }
  describe(info: MediaInfo) {
    this.info = info
    this.sync()
  }
  get state() {
    return this.current
  }
  get lastSnapshot() {
    return this.last
  }
  get audioTracks() {
    const s = this.player.getSnapshot()
    return {
      tracks: s.audioTracks.map(appTrack),
      selectedId: s.audioTrackId ? Number(s.audioTrackId.replace(/^audio-/, '')) : undefined,
    }
  }
  async selectAudioTrack(id: number) {
    if (!this.destroyed && this.onSelect) await this.onSelect(id)
  }
  private sync() {
    if (this.destroyed) return
    const s = this.player.getSnapshot()
    if (s.status === 'opening') {
      this.failure = undefined
      this.info = undefined
      this.pendingAutoplay = false
    }
    if (s.canPlay) this.last = s
    else if (s.lastError && s.lastError.sessionId === this.last.sessionId && this.last.canPlay) {
      // Retry may resume the interrupted target. History only sees confirmed playback state.
      this.last = {
        ...this.last,
        ...(s.lastError.playbackIntent && { playbackIntent: s.lastError.playbackIntent }),
        currentTime: s.lastError.currentTime,
        seekTarget: s.lastError.targetTime,
      }
    }
    const { id, title } = this.source
    if (s.engine && s.engine !== this.source.engine)
      this.source =
        s.engine === 'compat'
          ? { id, title, engine: 'compat', resourceId: id }
          : { id, title, engine: 'native', url: this.player.getVideoElement()?.currentSrc ?? '' }
    const source = this.source
    const base = { source, duration: s.duration ?? 0, rate: s.playbackRate }
    if (this.failure) this.current = { status: 'error', source, error: this.failure }
    else if (s.status === 'opening' || s.status === 'idle' || s.status === 'error')
      this.current = { status: 'loading', source }
    else if (s.status === 'seeking')
      this.current = {
        ...base,
        status: 'seeking',
        targetTime: s.seekTarget ?? s.currentTime,
        resumeAfterSeek: wantsPlayback(s),
      }
    else if (s.status === 'ended') this.current = { ...base, status: 'ended' }
    else this.current = { ...base, status: s.status, currentTime: s.currentTime }
    for (const listener of this.listeners) listener()
  }
  fail(error: PlaybackError) {
    this.failure = error
    this.sync()
  }
  get presentation(): MediaPresentation | undefined {
    const s = this.player.getSnapshot()
    if (!s.engine) return
    const stats = this.player.getStats()
    const video = this.player.getVideoElement()
    const size = this.info?.video
    return {
      engine: s.engine,
      firstFrame: s.canPlay && stats.firstFrameMs !== undefined,
      buffering: s.buffering || s.switchingEngine,
      width: video?.videoWidth || size?.width || 0,
      height: video?.videoHeight || size?.height || 0,
      backend: stats.videoDecoder === 'libav' ? 'hevc-wasm' : (stats.videoDecoder ?? 'unknown'),
      presenter: 'video',
      colorOutput: 'browser-managed',
      videoCodec: this.info?.videoCodec ?? size?.codec,
      videoFrameRate: size?.frameRate ?? stats.sourceFps,
      decodeFps: stats.decodeFps,
      renderFps: stats.presentedFps,
      frameWaitP95Ms: stats.frameWaitP95Ms,
      submittedFrames: stats.submittedFrames,
      droppedFrames: stats.droppedFrames,
      renderedFrames: stats.presentedFrames ?? video?.getVideoPlaybackQuality?.().totalVideoFrames,
      videoOffsetMs: stats.videoOffsetMs,
      audioAheadMs: stats.audioAheadMs,
      audioOutputChannels: stats.outputChannels,
      decodeThreads: stats.hevcThreads,
      sourceTransfer: size?.colorSpace?.transfer ?? undefined,
      sourcePrimaries: size?.colorSpace?.primaries ?? undefined,
      decoderWorkerCount: stats.decoderWorkerCount,
      linearMemoryBytes: stats.linearMemoryBytes,
      peakLinearMemoryBytes: stats.peakLinearMemoryBytes,
      fallbackReason: stats.singleThreadFallback ? 'single-thread-fallback' : undefined,
    }
  }
  get playbackInfo() {
    return this.presentation
  }
  readonly clock: PlaybackClock = {
    now: () => this.player.getCurrentTime(),
    snapshot: () => {
      const s = this.player.getSnapshot()
      return {
        currentTime: s.seekTarget ?? this.player.getCurrentTime(),
        duration: s.duration ?? 0,
        rate: s.playbackRate,
        paused: s.paused,
        muted: s.muted,
        volume: s.volume,
        seeking: s.status === 'seeking',
        ended: s.status === 'ended',
        buffered: s.buffered,
      }
    },
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener)
    listener()
    return () => {
      this.listeners.delete(listener)
    }
  }
  private openDialogs = 0
  private dialogResume?: {
    sessionId: PlayerSnapshot['sessionId']
    request: number
    muteIfBlocked: boolean
  }

  /** 多个弹窗共用一次暂停。换片或收到新的播放控制命令后，旧弹窗不再恢复播放。 */
  pauseForDialog() {
    const snapshot = this.player.getSnapshot()
    if (
      ++this.openDialogs === 1 &&
      snapshot.canPlay &&
      snapshot.status !== 'ended' &&
      wantsPlayback(snapshot)
    ) {
      this.commands.pause()
      this.dialogResume = {
        sessionId: snapshot.sessionId,
        request: this.playbackRequest,
        muteIfBlocked: false,
      }
    }
    return () => {
      if (--this.openDialogs || this.destroyed) return
      const resume = this.dialogResume
      this.dialogResume = undefined
      if (!resume || resume.request !== this.playbackRequest) return
      const current = this.player.getSnapshot()
      if (
        current.sessionId !== resume.sessionId ||
        !current.canPlay ||
        current.status === 'ended' ||
        this.failure ||
        wantsPlayback(current)
      )
        return
      void this.start(resume.muteIfBlocked).catch(commandError)
    }
  }

  start(muteIfBlocked = false): Promise<void> {
    // 弹窗可能先于首帧打开，延后本次自动播放。
    if (this.openDialogs && !this.destroyed) {
      const { sessionId, canPlay } = this.player.getSnapshot()
      if (canPlay) this.dialogResume = { sessionId, request: this.playbackRequest, muteIfBlocked }
      return Promise.resolve()
    }
    return this.requestPlayback(() => this.player.play(), muteIfBlocked)
  }
  private async requestPlayback(command: () => Promise<void>, muteIfBlocked = false) {
    const { canPlay, sessionId } = this.player.getSnapshot()
    if (!canPlay || this.destroyed) return
    const request = ++this.playbackRequest
    this.pendingAutoplay = false
    try {
      await command()
    } catch (error) {
      if (this.destroyed || (error instanceof Error && error.name === 'AbortError')) return
      if (!(error instanceof Error && error.name === 'NotAllowedError')) throw error
      // A late autoplay rejection must not mute a replacement or undo a later pause.
      const current = this.player.getSnapshot()
      if (request !== this.playbackRequest || current.sessionId !== sessionId || !current.canPlay)
        return
      if (muteIfBlocked && !current.muted) {
        this.player.setMuted(true)
        return this.start(false)
      }
      this.pendingAutoplay = true
    }
  }
  retryBlockedAutoplay() {
    if (this.pendingAutoplay) void this.start().catch(commandError)
  }
  readonly commands = {
    togglePlayback: () => {
      const state = this.player.getSnapshot()
      if (this.destroyed || !state.canPlay) return
      recordPlayerAction(wantsPlayback(state) ? 'pause' : 'play')
      return this.requestPlayback(() => this.player.togglePlayback()).catch(commandError)
    },
    seekBy: (seconds: number) => {
      if (!this.destroyed && this.player.getSnapshot().canPlay)
        void this.player.seekBy(seconds).catch(commandError)
    },
    play: async () => {
      if (this.destroyed) return
      recordPlayerAction('play')
      await this.start().catch(commandError)
    },
    pause: () => {
      if (this.destroyed) return
      this.playbackRequest++
      this.pendingAutoplay = false
      recordPlayerAction('pause')
      if (this.player.getSnapshot().canPlay) this.player.pause()
    },
    seek: (time: number) => {
      if (!this.destroyed && this.player.getSnapshot().canPlay)
        void this.player.seek(Math.max(0, time)).catch(commandError)
    },
    setRate: (rate: number) => {
      if (this.destroyed) return
      recordPlayerAction('rate', rate)
      this.player.setPlaybackRate(rate)
    },
    setMuted: (muted: boolean) => {
      if (!this.destroyed) this.player.setMuted(muted)
    },
    setVolume: (volume: number) => {
      if (!this.destroyed) this.player.setVolume(volume)
    },
    cancel: () => {
      if (this.destroyed) return
      this.playbackRequest++
      this.pendingAutoplay = false
      void this.player.close().catch(commandError)
    },
  }
  beginScrub = () => {
    if (this.destroyed || !this.player.getSnapshot().canPlay) return
    const gesture = this.player.beginScrub()
    if (!gesture) return
    return {
      move: gesture.move,
      finish: (time?: number) => {
        const operation = time === undefined ? gesture.cancel() : gesture.commit(time)
        void operation.catch(commandError)
      },
    }
  }
  registerDisposer(phase: PlayerRuntimeDisposePhase, dispose: () => void) {
    if (this.destroyed) {
      dispose()
      return () => {}
    }
    this.disposers[phase].add(dispose)
    return () => {
      this.disposers[phase].delete(dispose)
    }
  }
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.unsubscribe()
    this.listeners.clear()
    for (const phase of Object.values(this.disposers)) {
      for (const dispose of Array.from(phase).reverse())
        try {
          dispose()
        } catch (error) {
          commandError(error)
        }
      phase.clear()
    }
  }
}
