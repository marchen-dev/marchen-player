import {
  PLAYER_ACTION_CHANNEL,
  RENDERER_HEARTBEAT_CHANNEL,
} from '@marchen-dev/shared/constants/telemetry'
import * as ElectronSentry from '@sentry/electron/renderer'
import * as ReactSentry from '@sentry/react'
import { getPlaybackHeartbeat } from '../../playback-session'
import { connectPlayerActions } from '../../player-actions'

import { createSentryTelemetryClient } from '../client'
import { createRendererSentryOptions } from '../options'

export const initializeSentryTarget = () => {
  ElectronSentry.init(createRendererSentryOptions(), ReactSentry.init)
  connectPlayerActions((action, value) => {
    window.electron?.ipcRenderer.send(PLAYER_ACTION_CHANNEL, action, value)
  })
  // 只给本机主进程发心跳，不进入网络遥测或日志。
  let timer: ReturnType<typeof setInterval> | undefined
  const send = () => {
    try {
      window.electron?.ipcRenderer.send(
        RENDERER_HEARTBEAT_CHANNEL,
        document.hidden ? null : (getPlaybackHeartbeat() ?? {}),
      )
    } catch {
      // 退出时 IPC 可能已关闭。
    }
  }
  const sync = () => {
    clearInterval(timer)
    send()
    if (!document.hidden) timer = setInterval(send, 1000)
  }
  document.addEventListener('visibilitychange', sync)
  sync()
  return createSentryTelemetryClient()
}
