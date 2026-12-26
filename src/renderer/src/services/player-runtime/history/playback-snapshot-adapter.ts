import type { PlaybackState } from '@marchen/playback-core'
import type { SnapshotPort } from '../platform'
import type { PlayerRuntime } from '../runtime'
import type { PlaybackHistoryRepository } from './playback-history-adapter'

export interface PlaybackSnapshotAdapterOptions {
  runtime: PlayerRuntime
  hash: string
  logicalId: string
  video: HTMLVideoElement
  compatVideo: HTMLVideoElement
  snapshot: SnapshotPort
  repository: PlaybackHistoryRepository
  now?: () => number
  onError?: (error: unknown) => void
}

const pending = new Map<string, symbol>()
export function invalidateThumbnailWrites() {
  pending.clear()
}

const cooldown = 10000
const firstCapture = 3000
const afterSeek = 2000
const interval = 60000

/** 按实际播放时间累加。暂停、拖动、缓冲和倍速跳变都不能直接触发周期截图。 */
export class PlaybackSnapshotAdapter {
  private unsubscribe?: () => void
  private previous?: PlaybackState
  private tick = 0
  private elapsed = 0
  private due = firstCapture
  private lastAttempt = -Infinity
  private busy = false
  private disposed = false

  constructor(private readonly options: PlaybackSnapshotAdapterOptions) {}
  start() {
    if (this.unsubscribe || this.disposed) return
    this.unsubscribe = this.options.runtime.subscribe(() => this.observe())
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.unsubscribe?.()
    const state = this.options.runtime.state
    if (state.status === 'playing' && this.previous === state && this.elapsed > 0)
      this.tryCapture(state)
  }

  private observe() {
    const state = this.options.runtime.state
    const prev = this.previous
    const now = (this.options.now ?? Date.now)()
    const delta = now - this.tick
    this.previous = state
    this.tick = now
    if (state.status === 'idle' || state.source?.id !== this.options.logicalId) return
    if (state.status === 'seeking' || state.status === 'loading') {
      this.elapsed = 0
      this.due = state.status === 'seeking' ? afterSeek : firstCapture
      return
    }
    if (prev?.status !== 'playing' || prev.source !== state.source) return
    if (state.status === 'paused') {
      if (this.elapsed > 0 || state.currentTime > prev.currentTime) this.tryCapture(state)
      return
    }
    if (state.status !== 'playing') return
    const advanced = (state.currentTime - prev.currentTime) * 1000
    if (advanced <= 0) return
    this.elapsed += Math.max(0, Math.min(delta, advanced / state.rate))
    // 短片按预计实际播放时长提前首截，仍然只读当前帧。
    const shortClip = state.duration > 0 && state.duration / state.rate < 5
    const due =
      shortClip && this.due === firstCapture ? (state.duration / state.rate) * 300 : this.due
    if (this.elapsed >= due) this.tryCapture(state)
  }

  private tryCapture(state: Extract<PlaybackState, { status: 'playing' | 'paused' }>) {
    const { hash, logicalId, video, compatVideo, snapshot, repository, onError } = this.options
    const now = (this.options.now ?? Date.now)()
    if (
      this.busy ||
      state.source.id !== logicalId ||
      now - this.lastAttempt < cooldown ||
      state.currentTime <= 0 ||
      (state.duration > 0 &&
        state.currentTime >= state.duration - Math.min(0.25, state.duration * 0.1))
    )
      return
    this.busy = true
    this.lastAttempt = now
    this.elapsed = 0
    this.due = cooldown
    const token = Symbol('thumbnail')
    pending.set(hash, token)
    const active = state.source.engine === 'compat' ? compatVideo : video
    void snapshot
      .capture({ video: active })
      .then(async (thumbnail) => {
        if (!thumbnail || pending.get(hash) !== token) return
        await repository.update(hash, { thumbnail })
        if (this.due === cooldown) this.due = interval
      })
      .catch(onError ?? console.error)
      .finally(() => {
        this.busy = false
        if (pending.get(hash) === token) pending.delete(hash)
      })
  }
}
