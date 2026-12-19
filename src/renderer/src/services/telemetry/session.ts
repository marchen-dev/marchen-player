import type { TelemetryClient } from './contracts'
import { getLanguage } from '@renderer/lib/i18n'
import { configureTelemetry, telemetry } from './client'
import { createTelemetryContextStore } from './context'
import { playerEntry } from './entry'
import { getRendererTelemetryIdentity } from './identity'
import { configurePlaybackSessionContext } from './playback-session'

export const startTelemetrySession = async (options: {
  client: TelemetryClient
  launchSource?: string
}) => {
  const identity = await getRendererTelemetryIdentity()
  const context = createTelemetryContextStore({
    runtime: 'renderer',
    platform: identity.platform,
    arch: identity.arch,
    packageType: identity.packageType,
    appSessionId: identity.appSessionId,
    language: getLanguage,
  })
  const startedAt = Date.now()
  let ended = false

  context.setInstallId(identity.installId)
  configureTelemetry({
    client: options.client,
    contextProvider: () => ({ ...context.get(), ...playerEntry }),
  })
  configurePlaybackSessionContext(context.setPlaybackSessionId)
  telemetry.identify({ installId: identity.installId, appSessionId: context.appSessionId })
  telemetry.capture('app_session_started', {
    launch_source: options.launchSource,
    gpu_acceleration: identity.gpuAcceleration,
  })

  const end = async (
    reason: 'quit' | 'reload' | 'reset' | 'unknown' = 'unknown',
  ): Promise<void> => {
    if (ended) return
    ended = true
    telemetry.capture('app_session_ended', { duration_ms: Date.now() - startedAt, reason })
    await telemetry.flush()
  }

  const onPageHide = () => void end('quit')
  window.addEventListener('pagehide', onPageHide, { once: true })

  return {
    appSessionId: context.appSessionId,
    installId: identity.installId,
    setPlaybackSessionId: context.setPlaybackSessionId,
    end,
    dispose() {
      window.removeEventListener('pagehide', onPageHide)
      configurePlaybackSessionContext()
    },
  }
}

export type TelemetrySession = Awaited<ReturnType<typeof startTelemetrySession>>
