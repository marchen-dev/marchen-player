import type { PlaybackHeartbeat } from '@marchen-dev/shared/constants/telemetry'
import { nanoid } from 'nanoid'

let updateContext: (sessionId: string | undefined) => void = () => {}
let activeSessionId: string | undefined
let readPlayback: (() => PlaybackHeartbeat) | undefined

export const getPlaybackHeartbeat = () => readPlayback?.()

export const configurePlaybackSessionContext = (
  setter?: (sessionId: string | undefined) => void,
) => {
  updateContext = setter ?? (() => {})
}

export const beginPlaybackTelemetrySession = (snapshot?: () => PlaybackHeartbeat) => {
  readPlayback = snapshot
  const sessionId = nanoid()
  activeSessionId = sessionId
  updateContext(sessionId)
  return sessionId
}

export const endPlaybackTelemetrySession = (sessionId: string) => {
  if (activeSessionId !== sessionId) return
  activeSessionId = undefined
  readPlayback = undefined
  updateContext(undefined)
}
