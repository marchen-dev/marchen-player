import type { PlayerSnapshot } from '@marchen-dev/player'
import type { PlayerEngineState } from '@renderer/atoms/player-engine'

export function playbackStatus(
  s: Pick<PlayerSnapshot, 'status' | 'paused' | 'buffering' | 'switchingEngine' | 'seekTarget'>,
  engine: Pick<PlayerEngineState, 'error' | 'switching' | 'switchingAudio' | 'reconnecting'> | null,
  dragging: boolean,
  remoteStart = false,
) {
  if (engine?.reconnecting) return { kind: 'reconnecting', delay: 0 } as const
  if (engine?.error || s.status === 'error') return null
  if (s.status === 'idle' || s.status === 'opening')
    return { kind: 'preparing', delay: remoteStart ? 500 : 0 } as const
  if (dragging) return null
  if (engine?.switchingAudio) return { kind: 'changingAudio', delay: 500 } as const
  if (engine?.switching || s.switchingEngine) return { kind: 'changingEngine', delay: 500 } as const
  if (s.status === 'seeking')
    return { kind: 'buffering', delay: 500, target: s.seekTarget } as const
  if (s.buffering && !s.paused) return { kind: 'buffering', delay: 800 } as const
  return null
}
