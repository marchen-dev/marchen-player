import type { MediaEvent, MediaPort, PlaybackSource } from '@marchen/playback-core'
import type { Subscription } from 'rxjs'
import { Subject } from 'rxjs'
import { DecodeRate } from '../../media/decode-rate'

type Engine = 'native' | 'compat'
export interface ReadyMediaPort extends MediaPort {
  waitForPlayableData: () => Promise<void>
  waitForTransportReady?: () => Promise<void>
}

/** 会话只绑定这一个 Port；先取消旧事件、停止旧内核，再让新内核接管输出。 */
export class DualMediaAdapter implements ReadyMediaPort {
  private readonly subject = new Subject<MediaEvent>()
  readonly events$ = this.subject.asObservable()
  private readonly renderRate = import.meta.env.DEV ? new DecodeRate() : undefined
  private active?: ReadyMediaPort
  private subscription?: Subscription
  private destroyed = false
  private controls = { volume: 1, muted: false, rate: 1 }

  constructor(
    private readonly create: (engine: Engine) => ReadyMediaPort,
    private readonly onEngine: (engine: Engine | null) => void,
    private readonly getVideoMetadata: () =>
      { videoFrameRate?: number; videoCodec?: string } | undefined = () => undefined,
  ) {}

  setSource(source: PlaybackSource | null, sessionId: number) {
    if (import.meta.env.DEV) this.renderRate?.reset()
    this.subscription?.unsubscribe()
    this.subscription = undefined
    this.active?.destroy()
    this.active = undefined
    if (!source || this.destroyed) {
      this.onEngine(null)
      return
    }
    const engine = source.engine ?? 'native'
    const media = (this.active = this.create(engine))
    media.setVolume(this.controls.volume)
    media.setMuted(this.controls.muted)
    media.setRate(this.controls.rate)
    this.subscription = media.events$.subscribe((event) => {
      if (import.meta.env.DEV && event.type === 'seeking') this.renderRate?.reset()
      this.subject.next(event)
    })
    this.onEngine(engine)
    media.setSource(source, sessionId)
  }

  getPresentation = (diagnostics = false) => {
    const info = this.active?.getPresentation?.(diagnostics)
    const metadata = this.active ? this.getVideoMetadata() : undefined
    return {
      ...(info ?? {
        engine: 'native' as const,
        backend: 'unknown' as const,
        firstFrame: false,
        buffering: false,
        width: 0,
        height: 0,
      }),
      videoFrameRate: metadata?.videoFrameRate,
      videoCodec: info?.videoCodec ?? metadata?.videoCodec,
      ...(import.meta.env.DEV && diagnostics
        ? { renderFps: this.renderRate?.sample(info?.renderedFrames ?? Number.NaN) }
        : undefined),
    }
  }
  getSnapshot = () =>
    this.active?.getSnapshot() ?? {
      ...this.controls,
      currentTime: 0,
      duration: 0,
      paused: true,
      seeking: false,
      ended: false,
      buffered: [],
    }
  getAudioTracks = () => this.active?.getAudioTracks?.() ?? { tracks: [] }
  selectAudioTrack = async (id: number) => {
    if (!this.active?.selectAudioTrack) throw new Error('当前内核不支持切换音轨')
    await this.active.selectAudioTrack(id)
  }
  waitForPlayableData = () => this.active?.waitForPlayableData() ?? Promise.resolve()
  waitForTransportReady = () => this.active?.waitForTransportReady?.() ?? Promise.resolve()
  play = () => this.active?.play() ?? Promise.resolve()
  pause = () => this.active?.pause()
  seek = (time: number) => this.active?.seek(time)
  setVolume = (volume: number) => {
    this.controls.volume = volume
    this.active?.setVolume(volume)
  }
  setMuted = (muted: boolean) => {
    this.controls.muted = muted
    this.active?.setMuted(muted)
  }
  setRate = (rate: number) => {
    this.controls.rate = rate
    this.active?.setRate(rate)
  }
  destroy() {
    if (this.destroyed) return
    this.destroyed = true
    this.setSource(null, 0)
    this.subject.complete()
  }
}
