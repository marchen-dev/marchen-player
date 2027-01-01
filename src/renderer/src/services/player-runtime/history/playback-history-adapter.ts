import type { DB_History } from '@renderer/database/schemas/history'
import type { PlayerRuntime } from '@renderer/features/player/session/runtime'
import type { PlaybackState } from '@renderer/features/player/session/types'

export interface PlaybackHistoryRepository {
  update: (hash: string, changes: Partial<DB_History>) => PromiseLike<unknown>
}

export interface PlaybackHistoryAdapterOptions {
  runtime: PlayerRuntime
  hash: string
  repository: PlaybackHistoryRepository
  markStarted?: (animeId: number, episodeId: number, fileHash: string) => Promise<void>
  now?: () => number
  saveIntervalMs?: number
  onError?: (error: unknown) => void
}

/**
 * 把高频媒体时钟转换为低频 HISTORY 写入。
 * adapter 不持有 React 生命周期，换片和退出时由宿主显式 dispose。
 */
export class PlaybackHistoryAdapter {
  private readonly now: () => number
  private readonly saveIntervalMs: number
  private readonly onError: (error: unknown) => void
  private unsubscribe: (() => void) | null = null
  private writes: Promise<unknown> = Promise.resolve()
  private disposed = false
  private lastSavedAt = Number.NEGATIVE_INFINITY
  private started = false
  private match?: { animeId: number; episodeId: number }
  private confirmed?: PlaybackState
  private lastStatus: PlaybackState['status'] = 'idle'

  constructor(private readonly options: PlaybackHistoryAdapterOptions) {
    this.now = options.now ?? Date.now
    this.saveIntervalMs = options.saveIntervalMs ?? 2000
    this.onError = options.onError ?? console.error
  }

  start(): void {
    if (this.unsubscribe || this.disposed) return
    this.unsubscribe = this.options.runtime.subscribe(() =>
      this.handleState(this.options.runtime.state),
    )
    this.markStartedForState(this.options.runtime.state)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.unsubscribe?.()
    this.unsubscribe = null
    void this.persist(this.options.runtime.state, true)
  }

  /** 更新退出必须等待真实写入，不能使用吞掉错误的后台保存路径。 */
  async flush(): Promise<void> {
    await this.persist(this.options.runtime.state, true, true)
  }

  private handleState(state: PlaybackState): void {
    this.markStartedForState(state)
    if (this.disposed || !hasTimeline(state)) return
    const force =
      state.status === 'ended' || (state.status === 'paused' && this.lastStatus !== 'paused')
    void this.persist(state, force)
    this.lastStatus = state.status
  }

  private markStartedForState(state: PlaybackState): void {
    if (this.started || (state.status !== 'ready' && state.status !== 'playing')) return
    this.started = true
    this.markIfReady()
  }

  /** 优先播放时匹配可能晚于开播，甚至在暂停后才完成。两者到齐再标记。 */
  setMatch(hash: string, animeId: number, episodeId: number): void {
    if (this.disposed || hash !== this.options.hash || !animeId || !episodeId) return
    if (this.match?.animeId === animeId && this.match.episodeId === episodeId) return
    this.match = { animeId, episodeId }
    this.markIfReady()
  }

  private markIfReady(): void {
    if (!this.started || !this.match || !this.options.markStarted) return
    const { animeId, episodeId } = this.match
    void this.options.markStarted(animeId, episodeId, this.options.hash).catch(this.onError)
  }

  private async persist(state: PlaybackState, force: boolean, strict = false): Promise<void> {
    // 跳转请求只用于界面和故障恢复。退出时仅保存最近一次确认的位置。
    if (state.status === 'seeking') {
      if (!force || !this.confirmed) return
      state = this.confirmed
    }
    if (
      !hasTimeline(state) ||
      state.status === 'seeking' ||
      state.duration <= 0 ||
      !Number.isFinite(state.duration)
    )
      return
    // 打开时的初始快照还没有播放进度，不能覆盖上次的续播位置。
    if (state.status === 'ready' && state.currentTime === 0) return
    this.confirmed = state
    const now = this.now()
    if (!force && now - this.lastSavedAt < this.saveIntervalMs) return
    this.lastSavedAt = now
    const duration = finitePositive(state.duration)
    const progress = state.status === 'ended' ? duration : finitePositive(state.currentTime)
    try {
      const write = this.writes
        .catch(() => {})
        .then(() =>
          this.options.repository.update(this.options.hash, {
            progress,
            duration,
            updatedAt: new Date().toISOString(),
          }),
        )
      this.writes = write
      const result = await write
      if (strict && result === 0) throw new Error('播放历史记录不存在，无法确认保存')
    } catch (error) {
      this.onError(error)
      if (strict) throw error
    }
  }
}

const hasTimeline = (state: PlaybackState): state is Extract<PlaybackState, { duration: number }> =>
  'duration' in state

const finitePositive = (value: number | undefined) =>
  Number.isFinite(value) ? Math.max(0, value ?? 0) : 0
