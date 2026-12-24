import * as Sentry from '@sentry/electron/main'
import { app } from 'electron'

import { isTelemetryEnabled, SENTRY_DSN } from '../lib/env'
import { resolveGpuAcceleration } from '../lib/gpu-acceleration'
import { resolvePackageType } from '../lib/package-type'
import { getOrCreateTelemetryInstallId, telemetryAppSessionId } from './identity'
import { registerPreloadErrorBridge } from './preload-errors'

const buildTags = {
  app_target: __MARCHEN_TARGET__,
  runtime: 'main',
  dist: __MARCHEN_DIST__,
  commit: __MARCHEN_COMMIT__,
  platform: process.platform,
  arch: process.arch,
  package_type: resolvePackageType(),
  app_session_id: telemetryAppSessionId,
}

const mainAnrIntegrations = async () => {
  // 独立 Worker 在主线程阻塞时仍可发送事件。原生模块不可用时保留其余 Sentry 能力。
  try {
    const { eventLoopBlockIntegration } = await import('@sentry/electron/native')
    return [
      eventLoopBlockIntegration({
        threshold: 5000,
        maxEventsPerHour: 1,
        staticTags: buildTags,
      }),
    ]
  } catch (error) {
    console.warn('主进程卡死检测初始化失败', error)
    return []
  }
}

export const initializeMainTelemetry = async (): Promise<void> => {
  if (!SENTRY_DSN || !isTelemetryEnabled) return

  Sentry.init({
    integrations: await mainAnrIntegrations(),
    // 默认 Both 会重新注册 Sentry 协议并覆盖 marchen 的 secure 声明。
    // 已有 Preload bridge 承接 SDK 通信，固定 Electron IPC 保留应用协议权限。
    ipcMode: Sentry.IPCMode.Classic,
    dsn: SENTRY_DSN,
    release: __MARCHEN_RELEASE__,
    dist: __MARCHEN_DIST__,
    environment: __MARCHEN_ENVIRONMENT__,
    enableLogs: true,
    // 按产品决定完整上报诊断上下文，不在客户端做脱敏；见 docs/observability-runbook.md。
    sendDefaultPii: true,
    tracesSampleRate: 1,
  })
  Sentry.setTags(buildTags)
  // GPU 状态在 ready 之后才有效；主进程 scope 的 tag 会合并到 renderer 事件，便于按软件渲染筛选。
  void app.whenReady().then(() => Sentry.setTag('gpu_acceleration', resolveGpuAcceleration()))
  registerPreloadErrorBridge()

  const installId = await getOrCreateTelemetryInstallId()
  Sentry.setUser({ id: installId })
  Sentry.setTag('install_id', installId)
}

export const resetMainTelemetryIdentity = (): void => {
  Sentry.setUser(null)
  Sentry.setTag('install_id', undefined)
}
