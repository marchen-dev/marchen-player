import type { PlayerEvents, PlayerSnapshot } from '@marchen-dev/player'
import type { DurableMediaSource } from '@marchen-dev/shared/media'

/** Only renew a stale lease or re-resolve a provider URL. The transport owns transient retries. */
export function canRenewSource(
  kind: DurableMediaSource['kind'],
  error: Pick<PlayerEvents['error'], 'code' | 'httpStatus' | 'nativeCode'>,
  used: boolean,
) {
  if (used || !['provider-item', 'remote-url'].includes(kind)) return false
  if (error.nativeCode === 2) return true
  if (error.code !== 'network') return false
  return (
    error.httpStatus === 410 ||
    (kind === 'provider-item' && (error.httpStatus === 401 || error.httpStatus === 403))
  )
}

/** 只在已经正常推进过的播放遇到断粮时等待，按倍速换算出两秒所需的媒体时长。 */
export function rebufferSeconds(
  state: Pick<
    PlayerSnapshot,
    | 'status'
    | 'paused'
    | 'buffering'
    | 'switchingEngine'
    | 'playbackRate'
    | 'seekTarget'
    | 'playbackIntent'
  >,
  advanced: boolean,
) {
  if (
    !advanced ||
    state.status !== 'playing' ||
    state.paused ||
    state.playbackIntent !== 'play' ||
    !state.buffering ||
    state.switchingEngine ||
    state.seekTarget !== undefined
  )
    return 0
  return 2 * state.playbackRate
}
