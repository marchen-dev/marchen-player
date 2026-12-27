import type { AudioTrack, MediaInfo, Player, PlayerSnapshot } from '@marchen/player'
import type {
  MediaAudioTrack,
  MediaPresentation,
  PlaybackClock,
  PlaybackError,
  PlaybackMediaRestoreState,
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
    id: Number(track.id.replace(/^audio-/, '')),
    label: track.name || defaultAudioTrackLabel(track.number ?? index + 1),
    language: track.language,
    codec: track.codec,
    default: track.default,
    channels: track.channels ?? 0,
  }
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
  private internal = false
  private pendingAutoplay = false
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
    if (this.onSelect) await this.onSelect(id)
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
        resumeAfterSeek: !s.paused,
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
  async start(muteIfBlocked = false) {
    if (!this.player.getSnapshot().canPlay || this.destroyed) return
    this.pendingAutoplay = false
    try {
      await this.player.play()
    } catch (error) {
      if (this.destroyed || (error instanceof Error && error.name === 'AbortError')) return
      if (!(error instanceof Error && error.name === 'NotAllowedError')) throw error
      if (muteIfBlocked && !this.player.getSnapshot().muted) {
        this.player.setMuted(true)
        return this.start(false)
      }
      this.pendingAutoplay = true
    }
  }
  retryBlockedAutoplay() {
    if (this.pendingAutoplay) void this.start().catch(commandError)
  }
  restoreCommands<T>(run: () => T): T {
    const before = this.internal
    this.internal = true
    try {
      return run()
    } finally {
      this.internal = before
    }
  }
  readonly commands = {
    play: async () => {
      if (!this.internal) recordPlayerAction('play')
      await this.start().catch(commandError)
    },
    pause: () => {
      this.pendingAutoplay = false
      if (!this.internal) recordPlayerAction('pause')
      if (this.player.getSnapshot().canPlay) this.player.pause()
    },
    seek: (time: number) => {
      if (!this.internal) recordPlayerAction('seek', time)
      if (this.player.getSnapshot().canPlay)
        void this.player.seek(Math.max(0, time)).catch(commandError)
    },
    setRate: (rate: number) => {
      if (!this.internal) recordPlayerAction('rate', rate)
      this.player.setPlaybackRate(rate)
    },
    setMuted: (muted: boolean) => this.player.setMuted(muted),
    setVolume: (volume: number) => this.player.setVolume(volume),
    restore: (state: PlaybackMediaRestoreState) =>
      this.restoreCommands(() => {
        this.commands.setVolume(state.volume)
        this.commands.setMuted(state.muted)
        this.commands.setRate(state.rate)
        this.commands.seek(state.currentTime)
        if (state.paused) this.commands.pause()
        else void this.commands.play()
      }),
    cancel: () => {
      void this.player.close().catch(commandError)
    },
  }
  beginNativeScrub = () => {
    if (!this.player.getSnapshot().canPlay) return
    const gesture = this.player.beginNativeScrub()
    if (!gesture) return
    return {
      move: gesture.move,
      finish: (time?: number) => {
        if (time !== undefined) recordPlayerAction('seek', time)
        void gesture.finish(time).catch(commandError)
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
