import type { PlaybackHeartbeat, PlayerAction } from '@marchen-dev/shared/constants/telemetry'
import type { BrowserWindow, WebContents } from 'electron'
import { writeLog } from '@main/lib/diagnostic-log'
import {
  PLAYER_ACTION_CHANNEL,
  RENDERER_HEARTBEAT_CHANNEL,
} from '@marchen-dev/shared/constants/telemetry'
import * as Sentry from '@sentry/electron/main'
import { app, powerMonitor } from 'electron'

const TIMEOUT_MS = 5000

// getAppMetrics 的 CPU 是两次读取间的平均值。只在超时后采样，正常播放不轮询进程。
function metrics(pid: number) {
  try {
    return app.getAppMetrics().find((item) => item.pid === pid)
  } catch {
    return undefined
  }
}

async function sample(contents: WebContents, pid: number, active: () => boolean) {
  const stacks: string[] = []
  metrics(pid)
  // 空闲的 JS 线程可能永远不返回栈。限制等待时间，抓不到也发送 ANR。
  for (let i = 0; i < 5 && active(); i++) {
    try {
      const stack = await Promise.race([
        contents.mainFrame.collectJavaScriptCallStack(),
        new Promise<null>((resolve) => setTimeout(resolve, 150, null)),
      ])
      if (stack === null) break
      if (stack && !stack.includes('Website owner has not opted in')) stacks.push(stack)
    } catch {
      break
    }
    if (i < 4) await new Promise((resolve) => setTimeout(resolve, 60))
  }
  const info = metrics(pid)
  return {
    stacks,
    cpu_percent: info?.cpu.percentCPUUsage,
    working_set_kb: info?.memory.workingSetSize,
  }
}

/** 每个窗口保留最近一次心跳和十步操作。持续失联只报一次，恢复后重新计时。 */
export function monitorRenderer(window: BrowserWindow) {
  if (!Sentry.isInitialized()) return
  const contents = window.webContents
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastBeat = 0
  let playback: Partial<PlaybackHeartbeat> = {}
  let incident: string | undefined
  let suspended = false
  let locked = false

  // 按操作更新，心跳不重复传输。主进程原生 watchdog 会定期复制 global scope。
  // Sentry 默认深度会将嵌套数组内的对象折叠为 [Object]，每一步直接用一行文字。
  let actions: string[] = []
  const clearActions = () => {
    actions = []
    Sentry.getGlobalScope().setContext('player_actions', null)
  }
  contents.ipc.on(PLAYER_ACTION_CHANNEL, (event, action: PlayerAction, value?: string | number) => {
    if (event.senderFrame !== contents.mainFrame || typeof action !== 'string') return
    if (value !== undefined && typeof value !== 'string' && typeof value !== 'number') return
    const detail = value === undefined ? '' : ` ${value}`
    actions = [...actions.slice(-9), `${new Date().toISOString()} ${action}${detail}`]
    Sentry.getGlobalScope().setContext('player_actions', { recent: actions })
  })

  const stop = () => {
    clearTimeout(timer)
    timer = undefined
    lastBeat = 0
    incident = undefined
    playback = {}
  }
  const visible = () =>
    !suspended && !locked && !window.isDestroyed() && window.isVisible() && !window.isMinimized()

  const timeout = async () => {
    timer = undefined
    if (!visible() || contents.isDestroyed()) return
    // 主线程自己阻塞时，已排队的心跳也会延迟。让 IPC 先排空再判定。
    if (performance.now() - lastBeat > TIMEOUT_MS + 1000) {
      const previous = lastBeat
      await new Promise((resolve) => setTimeout(resolve, 250))
      if (lastBeat !== previous || !visible() || contents.isDestroyed()) return
    }
    const pid = contents.getOSProcessId()
    const id = crypto.randomUUID()
    incident = id
    const recent = actions
    const snapshot = playback
    const gap = Math.round(performance.now() - lastBeat)
    const details = { incident_id: id, pid, heartbeat_gap_ms: gap, ...snapshot }
    writeLog({ lv: 'warn', cat: 'window', msg: 'renderer_anr', data: details })
    const { stacks, ...usage } = await sample(contents, pid, () => incident === id)
    let frames: ReturnType<typeof Sentry.defaultStackParser> = []
    for (const stack of stacks) {
      try {
        frames = Sentry.defaultStackParser(stack)
        if (frames.length) break
      } catch {
        // 单个样本无法解析时保留原文，继续尝试下一份。
      }
    }
    Sentry.captureEvent({
      level: 'error',
      exception: {
        values: [
          {
            type: 'ApplicationNotResponding',
            value: `Renderer heartbeat missing for ${TIMEOUT_MS} ms`,
            mechanism: { type: 'ANR', handled: true },
            stacktrace: frames.length ? { frames } : undefined,
          },
        ],
      },
      tags: {
        'event.process': 'renderer',
        runtime: 'renderer',
        anr_stack: String(!!frames.length),
      },
      contexts: {
        player_actions: { recent },
        renderer_anr: { ...details, ...usage, sample_count: stacks.length },
      },
      extra: { renderer_stacks: stacks },
    })
  }

  contents.ipc.on(RENDERER_HEARTBEAT_CHANNEL, (event, state: PlaybackHeartbeat | null) => {
    if (event.senderFrame !== contents.mainFrame) return
    if (!state || !visible()) return stop()
    const now = performance.now()
    if (incident) {
      const data = { incident_id: incident, heartbeat_gap_ms: Math.round(now - lastBeat) }
      incident = undefined
      writeLog({ lv: 'info', cat: 'window', msg: 'renderer_anr_recovered', data })
      Sentry.logger.info('renderer_anr_recovered', data)
    }
    lastBeat = now
    playback = state
    if (timer) timer.refresh()
    else timer = setTimeout(() => void timeout().catch(() => {}), TIMEOUT_MS)
  })

  const suspend = () => {
    suspended = true
    stop()
  }
  const resume = () => {
    suspended = false
    stop()
  }
  const lock = () => {
    locked = true
    stop()
  }
  const unlock = () => {
    locked = false
    stop()
  }
  powerMonitor.on('suspend', suspend)
  powerMonitor.on('resume', resume)
  powerMonitor.on('lock-screen', lock)
  powerMonitor.on('unlock-screen', unlock)
  window.on('hide', stop)
  window.on('minimize', stop)
  const reset = () => {
    stop()
    clearActions()
  }
  contents.on('render-process-gone', reset)
  contents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) reset()
  })
  contents.once('destroyed', () => {
    reset()
    powerMonitor.off('suspend', suspend)
    powerMonitor.off('resume', resume)
    powerMonitor.off('lock-screen', lock)
    powerMonitor.off('unlock-screen', unlock)
  })
}
