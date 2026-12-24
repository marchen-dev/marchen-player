import type { Subscription } from 'rxjs'
import type {
  MediaEvent,
  MediaPort,
  PlaybackClock,
  PlaybackError,
  PlaybackMediaRestoreState,
  PlaybackMediaSnapshot,
  PlaybackSource,
  PlaybackState,
} from './types'
import { BehaviorSubject } from 'rxjs'
import { isAutoplayBlocked, normalizePlayError } from './errors'

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(Math.max(value, minimum), maximum)

/**
 * 将媒体后端的离散事件折叠成稳定播放状态，并提供统一命令入口。
 */
export class PlaybackSession {
  private readonly stateSubject = new BehaviorSubject<PlaybackState>({ status: 'idle' })
  private readonly subscription: Subscription
  private source: PlaybackSource | null = null
  private pendingSeekResume = false
  private scrub?: { resume: boolean; onSeeked: () => void }
  private activeSessionId = 0
  private blockedAutoplay = false
  private explicitPauseRequested = false
  private destroyed = false

  readonly state$ = this.stateSubject.asObservable()
  readonly clock: PlaybackClock

  constructor(private readonly media: MediaPort) {
    this.clock = {
      now: () => this.toLogicalTime(this.media.getSnapshot().currentTime),
      snapshot: () => {
        const value = this.toLogicalSnapshot(this.media.getSnapshot())
        return {
          ...value,
          buffered: value.buffered.map(([start, end]) => [start, end] as const),
        }
      },
    }
    this.subscription = media.events$.subscribe((event) => this.handleMediaEvent(event))
  }

  get currentState(): PlaybackState {
    return this.stateSubject.value
  }

  get shouldRetryAutoplay(): boolean {
    return this.blockedAutoplay
  }

  load(source: PlaybackSource): void {
    if (this.destroyed) return
    this.scrub = undefined
    const sessionId = ++this.activeSessionId
    if (this.source) this.media.setSource(null, sessionId)
    this.source = source
    this.pendingSeekResume = false
    this.blockedAutoplay = false
    this.explicitPauseRequested = false
    this.stateSubject.next({ status: 'loading', source })
    this.media.setSource(source, sessionId)
  }

  /** 取消当前媒体但保留 Session，可用于退出当前视频后再次加载。 */
  cancel(): void {
    if (this.destroyed) return
    this.scrub = undefined
    const sessionId = ++this.activeSessionId
    this.source = null
    this.pendingSeekResume = false
    this.blockedAutoplay = false
    this.explicitPauseRequested = false
    this.media.setSource(null, sessionId)
    this.stateSubject.next({ status: 'idle' })
  }

  async play(): Promise<void> {
    if (this.destroyed || !this.source) return
    if (this.scrub) {
      this.scrub.resume = true
      return
    }
    this.explicitPauseRequested = false
    const sessionId = this.activeSessionId
    const source = this.source
    try {
      await this.media.play()
    } catch (cause) {
      if (this.destroyed || sessionId !== this.activeSessionId || source !== this.source) return

      const snapshot = this.media.getSnapshot()
      if (source.autoplay && isAutoplayBlocked(cause)) {
        this.blockedAutoplay = true
        this.stateSubject.next(this.createTimedState('paused', snapshot))
        return
      }

      this.stateSubject.next({
        status: 'error',
        source,
        error: normalizePlayError(cause),
      })
    }
  }

  pause(): void {
    if (this.destroyed || !this.source) return
    this.blockedAutoplay = false
    if (this.scrub) this.scrub.resume = false
    this.explicitPauseRequested = true
    this.pendingSeekResume = false
    this.media.pause()
  }

  /** 原生拖动直接驱动同一个媒体元素，中途经过的位置不进入历史、完播和 seek 统计。 */
  beginNativeScrub() {
    if (this.destroyed || !this.source || this.source.engine === 'compat' || this.scrub) return
    const state = this.currentState
    if (state.status === 'error' || state.status === 'loading') return
    const start = this.media.getSnapshot()
    const origin = this.toLogicalTime(start.currentTime)
    let lastTarget: number | undefined
    let pending: number | undefined
    const gesture = {
      resume: !start.paused || this.pendingSeekResume,
      onSeeked: () => {
        if (pending !== undefined) move(pending)
      },
    }
    this.scrub = gesture
    this.explicitPauseRequested = false
    this.blockedAutoplay = false
    this.pendingSeekResume = false
    if (!start.paused) this.media.pause()
    this.stateSubject.next(this.createTimedState('paused', start))

    const move = (time: number) => {
      if (this.scrub !== gesture || !Number.isFinite(time)) return
      // 新的 currentTime 会打断正在解码的帧。只等当前帧，期间的移动合并为最后一个目标。
      pending = undefined
      if (lastTarget === time) return
      if (this.media.getSnapshot().seeking) {
        pending = time
        return
      }
      lastTarget = time
      this.media.seek(this.toElementTime(time, start.duration))
    }
    const finish = (time = origin) => {
      if (this.scrub !== gesture) return false
      this.scrub = undefined
      const { mediaSnapshot, targetTime } = this.beginSeek(time, gesture.resume)
      const target = this.toElementTime(targetTime, mediaSnapshot.duration)
      if (time !== lastTarget) {
        this.media.seek(target)
      } else if (!mediaSnapshot.seeking) {
        // 松手前已解码到目标，无须再写 currentTime 或等待不会再来的 seeked。
        this.finishSeek(mediaSnapshot)
      }
      return true
    }
    return { move, finish }
  }

  seek(time: number): void {
    if (this.scrub || this.destroyed || !this.source || !Number.isFinite(time)) return
    const { mediaSnapshot, targetTime } = this.beginSeek(time)
    this.media.seek(this.toElementTime(targetTime, mediaSnapshot.duration))
  }

  /** generation/transport 替换型 seek：先锁定逻辑目标，不在即将释放的旧媒体上 seek。 */
  beginSourceSeek(time: number): void {
    if (this.destroyed || !this.source || !Number.isFinite(time)) return
    this.beginSeek(time)
  }

  /** 换源失败后旧 producer 可能已经释放，清掉旧媒体并拒绝其迟到事件。 */
  failSourceSeek(error: PlaybackError): void {
    if (this.destroyed || !this.source) return
    this.pendingSeekResume = false
    this.blockedAutoplay = false
    this.media.setSource(null, ++this.activeSessionId)
    this.stateSubject.next({ status: 'error', source: this.source, error })
  }

  setVolume(volume: number): void {
    if (this.destroyed || !Number.isFinite(volume)) return
    this.media.setVolume(clamp(volume, 0, 1))
  }

  setMuted(muted: boolean): void {
    if (this.destroyed) return
    this.media.setMuted(muted)
  }

  setRate(rate: number): void {
    if (this.destroyed || !Number.isFinite(rate) || rate <= 0) return
    this.media.setRate(rate)
  }

  /** 换 transport/generation 后按原始逻辑时间恢复媒体元素状态。 */
  restore(state: PlaybackMediaRestoreState): void {
    if (this.destroyed || !this.source) return
    this.setVolume(state.volume)
    this.setMuted(state.muted)
    this.setRate(state.rate)

    const mediaSnapshot = this.media.getSnapshot()
    const logicalSnapshot = this.toLogicalSnapshot(mediaSnapshot)
    const duration = Math.max(0, logicalSnapshot.duration)
    const targetTime = duration > 0 ? clamp(state.currentTime, 0, duration) : state.currentTime
    const elementTarget = this.toElementTime(targetTime, mediaSnapshot.duration)
    const alreadyAtTarget =
      !mediaSnapshot.seeking && Math.abs(mediaSnapshot.currentTime - elementTarget) < 0.01
    this.pendingSeekResume = !state.paused
    if (alreadyAtTarget) {
      this.pendingSeekResume = false
      this.stateSubject.next(
        this.createTimedState(state.paused ? 'paused' : 'playing', mediaSnapshot),
      )
      if (!state.paused) void this.play()
      return
    }
    this.stateSubject.next({
      status: 'seeking',
      source: this.source,
      duration,
      targetTime,
      resumeAfterSeek: !state.paused,
      rate: state.rate,
    })
    this.media.seek(elementTarget)
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    this.scrub = undefined
    const sessionId = ++this.activeSessionId
    this.source = null
    this.pendingSeekResume = false
    this.subscription.unsubscribe()
    this.media.setSource(null, sessionId)
    this.media.destroy()
    this.stateSubject.next({ status: 'idle' })
    this.stateSubject.complete()
  }

  private handleMediaEvent(event: MediaEvent): void {
    if (this.destroyed || !this.source || event.sessionId !== this.activeSessionId) return

    if (this.scrub) {
      if (event.type === 'seeked') this.scrub.onSeeked()
      if (event.type !== 'error') return
      this.scrub = undefined
    }

    switch (event.type) {
      case 'load-start':
        this.stateSubject.next({ status: 'loading', source: this.source })
        break
      case 'metadata':
      case 'can-play':
        this.stateSubject.next(
          this.createTimedState(event.snapshot.paused ? 'ready' : 'playing', event.snapshot),
        )
        break
      case 'play':
        this.blockedAutoplay = false
        this.pendingSeekResume = false
        this.stateSubject.next(this.createTimedState('playing', event.snapshot))
        break
      case 'pause':
        if (
          !this.explicitPauseRequested &&
          this.source.autoplay &&
          event.snapshot.currentTime <= 0.1 &&
          !event.snapshot.ended
        ) {
          this.blockedAutoplay = true
        }
        this.explicitPauseRequested = false
        if (this.currentState.status !== 'seeking') {
          this.stateSubject.next(this.createTimedState('paused', event.snapshot))
        }
        break
      case 'time-update':
        if (event.snapshot.currentTime > 0.1) this.blockedAutoplay = false
        this.updateTimedState(event.snapshot)
        break
      case 'rate-change':
        this.updateTimedState(event.snapshot)
        break
      case 'volume-change':
        break
      case 'seeking':
        {
          const snapshot = this.toLogicalSnapshot(event.snapshot)
          this.stateSubject.next({
            status: 'seeking',
            source: this.source,
            duration: snapshot.duration,
            targetTime: snapshot.currentTime,
            resumeAfterSeek: this.pendingSeekResume,
            rate: snapshot.rate,
          })
        }
        break
      case 'seeked':
        // 旧的 seeked 可能在松手跳到最终位置后才派发。
        if (this.source.engine !== 'compat' && event.snapshot.seeking) return
        this.finishSeek(event.snapshot)
        break
      case 'ended':
        this.pendingSeekResume = false
        this.stateSubject.next({
          status: 'ended',
          source: this.source,
          duration: this.toLogicalSnapshot(event.snapshot).duration,
          rate: event.snapshot.rate,
        })
        break
      case 'error':
        this.pendingSeekResume = false
        this.stateSubject.next({ status: 'error', source: this.source, error: event.error })
        break
    }
  }

  private finishSeek(snapshot: PlaybackMediaSnapshot) {
    const shouldResume = this.pendingSeekResume
    this.pendingSeekResume = false
    this.stateSubject.next(
      this.createTimedState(shouldResume || !snapshot.paused ? 'playing' : 'paused', snapshot),
    )
    if (shouldResume) void this.play()
  }

  private createTimedState(
    status: 'ready' | 'playing' | 'paused',
    snapshot: PlaybackMediaSnapshot,
  ): Extract<PlaybackState, { status: 'ready' | 'playing' | 'paused' }> {
    const logical = this.toLogicalSnapshot(snapshot)
    return {
      status,
      source: this.source!,
      duration: logical.duration,
      currentTime: logical.currentTime,
      rate: logical.rate,
    }
  }

  private beginSeek(
    time: number,
    resume?: boolean,
  ): {
    mediaSnapshot: PlaybackMediaSnapshot
    targetTime: number
  } {
    const mediaSnapshot = this.media.getSnapshot()
    const snapshot = this.toLogicalSnapshot(mediaSnapshot)
    const duration = Number.isFinite(snapshot.duration) ? Math.max(snapshot.duration, 0) : 0
    const targetTime = duration > 0 ? clamp(time, 0, duration) : Math.max(time, 0)
    if (resume !== undefined) this.pendingSeekResume = resume
    else if (this.currentState.status !== 'seeking')
      this.pendingSeekResume = this.currentState.status === 'playing'
    this.stateSubject.next({
      status: 'seeking',
      source: this.source!,
      duration,
      targetTime,
      resumeAfterSeek: this.pendingSeekResume,
      rate: mediaSnapshot.rate,
    })
    return { mediaSnapshot, targetTime }
  }

  private updateTimedState(snapshot: PlaybackMediaSnapshot): void {
    const { status } = this.currentState
    if (status !== 'ready' && status !== 'playing' && status !== 'paused') return
    this.stateSubject.next(this.createTimedState(status, snapshot))
  }

  private toLogicalTime(elementTime: number): number {
    const offset = this.source?.timeline?.offset ?? 0
    const duration = this.source?.timeline?.originalDuration
    const logical = Math.max(0, offset + finiteOr(elementTime, 0))
    return duration && duration > 0 ? clamp(logical, 0, duration) : logical
  }

  private toElementTime(logicalTime: number, elementDuration: number): number {
    const offset = this.source?.timeline?.offset ?? 0
    const local = Math.max(0, logicalTime - offset)
    return elementDuration > 0 ? clamp(local, 0, elementDuration) : local
  }

  private toLogicalSnapshot(snapshot: PlaybackMediaSnapshot): PlaybackMediaSnapshot {
    const duration = this.source?.timeline?.originalDuration
    const logicalDuration = duration && duration > 0 ? duration : snapshot.duration
    const offset = this.source?.timeline?.offset ?? 0
    return {
      ...snapshot,
      currentTime: this.toLogicalTime(snapshot.currentTime),
      duration: logicalDuration,
      buffered: snapshot.buffered.map(([start, end]) => [
        clamp(offset + start, 0, logicalDuration),
        clamp(offset + end, 0, logicalDuration),
      ]),
    }
  }
}

const finiteOr = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback)
