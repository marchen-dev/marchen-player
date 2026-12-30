import type { PlayerAction } from '@marchen-dev/shared/constants/telemetry'

// 在桌面端遥测初始化后才连接。关键操作立即发送，避免卡死前最后一次操作等不到心跳。
let send: ((action: PlayerAction, value?: string | number) => void) | undefined

export function connectPlayerActions(sender: typeof send) {
  send = sender
}

export function recordPlayerAction(action: PlayerAction, value?: string | number) {
  try {
    send?.(action, value)
  } catch {
    // 窗口关闭时 IPC 可能已不可用。
  }
}
