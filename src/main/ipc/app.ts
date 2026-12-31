import type { DiagnosticLogLevel } from '@main/lib/diagnostic-log'
import type { FeedbackInput } from '@main/telemetry/feedback'
import fs from 'node:fs/promises'
import path from 'node:path'
import { artworkCache } from '@main/lib/artwork-cache'
import { logDirectory, writeLog } from '@main/lib/diagnostic-log'
import { fileOpenRequests } from '@main/lib/file-open-requests'
import { resolveGpuAcceleration } from '@main/lib/gpu-acceleration'
import { resolvePackageType } from '@main/lib/package-type'
import {
  acknowledgeUpdateSave,
  checkForDesktopUpdates,
  downloadDesktopUpdate,
  getInstalledUpdateNotice,
  getUpdateState,
  installDesktopUpdate,
  openUpdateDownloadPage,
  setInstallOnQuit,
  setUpdatePlaybackState,
} from '@main/lib/update'
import { isFeedbackAvailable, sendFeedback } from '@main/telemetry/feedback'
import { getOrCreateTelemetryInstallId, telemetryAppSessionId } from '@main/telemetry/identity'
import { getMainWindow } from '@main/windows/main'
import { createPlaybackSize, movePlaybackWindowOnWindows } from '@main/windows/playback-size'
import { performClearData } from '@main/windows/setting'
import { tipc } from '@marchen-dev/electron-ipc/main'
import { isVideoFile } from '@marchen-dev/shared/media'
import { app, BrowserWindow, dialog, screen, shell } from 'electron'
import { t as translate } from '../lib/i18n'

const t = tipc.create()

interface RendererLogEntry {
  t?: string
  lv: DiagnosticLogLevel
  cat?: string
  msg: string
  op?: string
  data?: unknown
}

const LOG_LEVELS = new Set<unknown>(['debug', 'info', 'warn', 'error'])
/** 单批上限，防止异常 renderer 一次塞入过多条目 */
const MAX_LOG_BATCH = 200

const playbackSizes = new WeakMap<BrowserWindow, ReturnType<typeof createPlaybackSize>>()

export const appGroup = {
  movePlaybackWindow: t.procedure
    .input<{ x: number; y: number }>()
    .action(async ({ context, input }) => {
      const win = getMainWindow()
      if (
        !win ||
        win.webContents !== context.sender ||
        !win.isFocused() ||
        win.isMaximized() ||
        win.isFullScreen() ||
        win.isMinimized()
      )
        return
      if (!Number.isSafeInteger(input?.x) || !Number.isSafeInteger(input?.y)) return
      const bounds = win.getBounds()
      const { width, height } = bounds
      const area = screen.getDisplayMatching({ x: input.x, y: input.y, width, height }).workArea
      // 跨屏时允许窗口部分移出工作区，但保留可抓取的顶部区域。
      const x = Math.max(area.x - width + 80, Math.min(input.x, area.x + area.width - 80))
      const y = Math.max(area.y, Math.min(input.y, area.y + area.height - 48))
      if (process.platform === 'win32') movePlaybackWindowOnWindows(win, bounds, x, y)
      else win.setPosition(x, y)
    }),
  setPlaybackRatio: t.procedure.input<{ ratio: number }>().action(async ({ context, input }) => {
    const win = getMainWindow()
    if (!win || win.webContents !== context.sender) return
    let update = playbackSizes.get(win)
    if (!update) {
      update = createPlaybackSize(win, (bounds) => screen.getDisplayMatching(bounds).workArea)
      playbackSizes.set(win, update)
    }
    update(input.ratio)
  }),
  torrentOpenReady: t.procedure.action(async ({ context }) => {
    if (getMainWindow()?.webContents !== context.sender) return
    fileOpenRequests.torrentReady((request) => context.sender.send('openTorrent', request))
  }),
  torrentHandled: t.procedure.input<{ id: string }>().action(async ({ context, input }) => {
    if (getMainWindow()?.webContents === context.sender) fileOpenRequests.torrentHandled(input.id)
  }),
  fileOpenReady: t.procedure.action(async ({ context }) => {
    // 只允许当前主窗口声明就绪，避免旧窗口或其他页面消费请求。
    const window = getMainWindow()
    if (!window || window.webContents !== context.sender) return
    fileOpenRequests.rendererReady((path) => {
      context.sender.send('importAnime', { path })
    })
  }),
  getTelemetryIdentity: t.procedure.action(async () => ({
    installId: await getOrCreateTelemetryInstallId(),
    appSessionId: telemetryAppSessionId,
    platform: process.platform,
    arch: process.arch,
    packageType: resolvePackageType(),
    gpuAcceleration: resolveGpuAcceleration(),
  })),

  windowAction: t.procedure
    .input<{
      action:
        | 'close'
        | 'minimize'
        | 'maximum'
        | 'restart'
        | 'reset'
        | 'laungh-at-login'
        | 'enter-full-screen'
        | 'leave-full-screen'
        | 'switch-full-screen'
        | 'hidden-title-bar'
        | 'show-title-bar'
      checked?: boolean
    }>()
    .action(async ({ context, input }) => {
      const webcontent = context.sender
      const window = BrowserWindow.fromWebContents(webcontent)
      if (!window) return

      switch (input.action) {
        case 'close': {
          window.close()
          break
        }
        case 'minimize': {
          window.minimize()
          break
        }
        case 'maximum': {
          if (window.isMaximized()) {
            window.unmaximize()
          } else {
            window.maximize()
          }
          break
        }
        case 'restart': {
          getMainWindow()?.reload()
          break
        }
        case 'reset': {
          // renderer 已完成确认，这里不再二次确认
          performClearData()
          break
        }
        case 'laungh-at-login': {
          app.setLoginItemSettings({
            openAtLogin: input.checked,
          })
          break
        }
        case 'switch-full-screen': {
          if (window.isFullScreen()) {
            window.setFullScreen(false)
          } else {
            window.setFullScreen(true)
          }
          break
        }
        case 'enter-full-screen': {
          window.setFullScreen(true)
          break
        }
        case 'leave-full-screen': {
          window.setFullScreen(false)
          break
        }
        case 'hidden-title-bar': {
          // 以主进程的真实全屏状态兜底，防止切换前排队的隐藏请求遮掉系统退出入口。
          if (!window.isFullScreen()) window.setWindowButtonVisibility(false)
          break
        }
        case 'show-title-bar': {
          window?.setWindowButtonVisibility(true)
          break
        }
      }
    }),

  setInstallOnQuit: t.procedure
    .input<{ enabled: boolean }>()
    .action(async ({ input }) => setInstallOnQuit(input.enabled)),
  checkUpdate: t.procedure.action(() => checkForDesktopUpdates()),
  getInstalledUpdate: t.procedure.action(() => getInstalledUpdateNotice()),
  getUpdateState: t.procedure.action(async () => getUpdateState()),
  downloadUpdate: t.procedure.action(() => downloadDesktopUpdate()),
  installUpdate: t.procedure.action(() => installDesktopUpdate()),
  openUpdateDownload: t.procedure.action(() => openUpdateDownloadPage()),
  updateSaved: t.procedure
    .input<{ id: string; success: boolean; message?: string }>()
    .action(async ({ input }) => acknowledgeUpdateSave(input.id, input.success, input.message)),
  updatePlaybackState: t.procedure
    .input<{ playing: boolean }>()
    .action(async ({ input }) => setUpdatePlaybackState(input.playing)),

  /**
   * 在系统文件管理器中定位视频文件（影视库右键「在 Finder 中显示」）。
   * renderer 传入的是 history 中保存的路径，这里仍校验绝对路径、视频扩展名与文件存在，
   * 避免任意路径被用来探测或打开非媒体文件。
   */
  showItemInFolder: t.procedure.input<{ path: string }>().action(async ({ input }) => {
    const target = input.path
    if (!path.isAbsolute(target) || !isVideoFile(target)) throw new Error('INVALID_MEDIA_PATH')
    const stats = await fs.stat(target).catch(() => null)
    if (!stats?.isFile()) throw new Error('MEDIA_FILE_NOT_FOUND')
    shell.showItemInFolder(target)
  }),

  hasArtwork: t.procedure.input<{ src: string }>().action(async ({ context, input }) => {
    if (getMainWindow()?.webContents !== context.sender) return false
    return artworkCache().has(input?.src)
  }),
  getNetworkCacheSize: t.procedure.action(async ({ context }) => {
    const [http, images] = await Promise.all([
      context.sender.session.getCacheSize(),
      artworkCache().size(),
    ])
    return http + images
  }),
  clearNetworkCache: t.procedure.action(async ({ context }) => {
    await Promise.all([context.sender.session.clearCache(), artworkCache().clear()])
  }),

  /**
   * 接收 renderer 批量发来的诊断日志。main 是唯一写入者，避免多进程追加交错；
   * 只做最小形状校验，异常条目直接丢弃。
   */
  appendLogs: t.procedure.input<{ entries: RendererLogEntry[] }>().action(async ({ input }) => {
    for (const entry of input.entries.slice(0, MAX_LOG_BATCH)) {
      if (!LOG_LEVELS.has(entry?.lv) || typeof entry.msg !== 'string') continue
      writeLog({
        t: typeof entry.t === 'string' ? entry.t : undefined,
        lv: entry.lv,
        src: 'renderer',
        cat: typeof entry.cat === 'string' ? entry.cat : 'renderer',
        msg: entry.msg,
        op: typeof entry.op === 'string' ? entry.op : undefined,
        data: entry.data,
      })
    }
  }),
  feedbackAvailable: t.procedure.action(async () => isFeedbackAvailable()),
  sendFeedback: t.procedure.input<FeedbackInput>().action(async ({ input }) => sendFeedback(input)),
  openLogDirectory: t.procedure.action(async () => {
    const error = await shell.openPath(logDirectory())
    if (error) throw new Error(error)
  }),

  confirmationDialog: t.procedure.input<{ title: string }>().action(async ({ input }) => {
    const result = await dialog.showMessageBox({
      type: 'warning',
      message: input.title,
      buttons: [translate('common:action.cancel'), translate('common:action.confirm')],
    })
    return !!result.response
  }),

  addRecentDocument: t.procedure.input<{ path: string }>().action(async ({ input }) => {
    app.addRecentDocument(input.path)
  }),
}
