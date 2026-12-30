import type { PlayerEvents } from '@marchen-dev/player'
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
