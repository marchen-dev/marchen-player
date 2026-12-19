export type UpdatePhase =
  | 'idle'
  | 'checking'
  | 'upToDate'
  | 'available'
  | 'downloading'
  | 'preparing'
  | 'ready'
  | 'installing'
  | 'error'
/**
 * 最近一次检查或下载的结果，供页面上报埋点（主进程不直接接 PostHog）。
 * id 在主进程内递增，页面按 id 去重；只保留最近一次。
 */
export type DesktopUpdateOutcome =
  | {
      id: number
      kind: 'check'
      /** 最终使用的更新源：mirror（R2 镜像）或 github */
      source: 'mirror' | 'github'
      /** 是否从镜像回退到了 GitHub */
      fellBack: boolean
      /** startup：启动后自动检查；manual：关于页或菜单手动检查 */
      trigger: 'startup' | 'manual'
      result: 'available' | 'up_to_date' | 'failed'
      durationMs: number
      targetVersion?: string
      errorCode?: string
    }
  | {
      id: number
      kind: 'download'
      source: 'mirror' | 'github'
      fellBack: boolean
      result: 'success' | 'failed'
      durationMs: number
      targetVersion: string
      /** differential：按 blockmap 只下载变化的块；full：完整安装包 */
      mode: 'differential' | 'full'
      /** 尝试了差分但失败、退回完整下载时的原因 */
      fallbackReason?: string
      /** 实际下载的字节数（差分时只算变化的部分） */
      downloadedBytes?: number
      /** 完整安装包大小 */
      fileSize?: number
      errorCode?: string
    }

export interface DesktopUpdateState {
  revision: number
  /**
   * linux：AppImage，可应用内下载安装；linux-manual：deb 等系统包，只检查新版本并引导去下载页，
   * 不在应用内替换自身。
   */
  platform: 'mac' | 'windows' | 'linux' | 'linux-manual' | 'unsupported'
  phase: UpdatePhase
  version?: string
  notes?: string
  percent?: number
  /** 下载阶段已接收字节数，来自 electron-updater 的 download-progress 事件 */
  transferred?: number
  /** 下载阶段安装包总字节数 */
  total?: number
  /** 下载阶段即时速度（字节 / 秒），用于展示速度与估算剩余时间 */
  bytesPerSecond?: number
  error?: string
  outcome?: DesktopUpdateOutcome
}
