import type { DesktopUpdateOutcome, DesktopUpdateState } from '@marchen/shared/types/update'
import type { SparkleBridge } from '@marchen/sparkle-updater'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeLog } from '@main/lib/diagnostic-log'
import { getMainWindow } from '@main/windows/main'
import { getRendererHandlers } from '@main/windows/setting'
import { parseReleaseVersion, updateFeedURL } from '@marchen/shared/update-policy'
import { loadSparkleBridge } from '@marchen/sparkle-updater'
import { app, dialog, shell } from 'electron'
import logger from 'electron-log'
import updater from 'electron-updater'
import { describeMainError, t } from './i18n'
import { UpdateSaveBarrier } from './update-save'
import { UpdateDownloadTracker, updateErrorCode } from './update-telemetry'
import { isVersionUpgrade } from './update-version'
import { parseReleaseNotes } from './utils'

const releasePage = 'https://github.com/marchen-dev/marchen-player/releases'
const { autoUpdater } = updater
let bridge: SparkleBridge | undefined
let initialized = false
// Windows / Linux 共用 electron-updater，配置完成前不响应检查、下载与安装。
let updaterConfigured = false
let quitting = false
let installing = false
let checkPromise: Promise<unknown> | undefined
let downloadPromise: Promise<unknown> | undefined
/** 埋点：结果编号、当前检查与下载的起始时间和过程记录 */
// 以启动时间起算：跨启动也单调递增，页面用它去重时不会把新结果误当成已上报
let outcomeId = Date.now()
/** 新版本完整安装包的大小，来自渠道文件 */
let pendingFileSize: number | undefined
let checkRun: { trigger: 'startup' | 'manual'; startedAt: number } | undefined
let downloadRun:
  { tracker: UpdateDownloadTracker; startedAt: number; fileSize?: number } | undefined
let state: DesktopUpdateState = {
  revision: 0,
  phase: 'idle',
  platform:
    process.platform === 'darwin'
      ? 'mac'
      : process.platform === 'win32'
        ? 'windows'
        : process.platform === 'linux'
          ? // AppImage 运行时注入 APPIMAGE；deb 等系统包没有，由包管理器负责替换文件。
            process.env.APPIMAGE
            ? 'linux'
            : 'linux-manual'
          : 'unsupported',
}
/** 使用 electron-updater 检查更新的平台 */
const usesElectronUpdater = () =>
  state.platform === 'windows' || state.platform === 'linux' || state.platform === 'linux-manual'
/** 可在应用内下载并替换自身的平台 */
const canInstallInApp = () => state.platform === 'windows' || state.platform === 'linux'
const barrier = new UpdateSaveBarrier((id) => {
  const win = getMainWindow()
  // 主窗口关闭前已完成同一保存屏障；无窗口时没有仍在播放的会话。
  if (!win || win.isDestroyed()) {
    barrier.finish(id, true)
    return
  }
  getRendererHandlers()?.prepareUpdate.send(id)
})
/** 下载进度的空值，开始新下载或已是最新时清掉上一次的残留数值 */
const emptyProgress = {
  percent: undefined,
  transferred: undefined,
  total: undefined,
  bytesPerSecond: undefined,
}
const publish = (patch: Partial<DesktopUpdateState>) => {
  state = { ...state, ...patch, revision: state.revision + 1 }
  getRendererHandlers()?.desktopUpdate.send(state)
}
type OutcomeInput = DesktopUpdateOutcome extends infer O
  ? O extends DesktopUpdateOutcome
    ? Omit<O, 'id'>
    : never
  : never
/** 生成一次检查或下载的结果，调用方把它和状态变化一起推给页面上报 */
const nextOutcome = (outcome: OutcomeInput): Pick<DesktopUpdateState, 'outcome'> => ({
  outcome: { ...outcome, id: ++outcomeId } as DesktopUpdateOutcome,
})
/** 检查结束：有进行中的检查才记录，同一次检查只记一次 */
const finishCheck = (
  result: 'available' | 'up_to_date' | 'failed',
  extra: { targetVersion?: string; errorCode?: string } = {},
): Partial<DesktopUpdateState> => {
  const run = checkRun
  if (!run) return {}
  checkRun = undefined
  return nextOutcome({
    kind: 'check',
    trigger: run.trigger,
    result,
    durationMs: Date.now() - run.startedAt,
    ...extra,
  })
}
/** 下载结束：成功或失败各记一次，带上下载方式与实际下载量 */
const finishDownload = (
  result: 'success' | 'failed',
  errorCode?: string,
): Partial<DesktopUpdateState> => {
  const run = downloadRun
  if (!run || !state.version) return {}
  downloadRun = undefined
  return nextOutcome({
    kind: 'download',
    result,
    durationMs: Date.now() - run.startedAt,
    targetVersion: state.version,
    mode: run.tracker.mode,
    fallbackReason: run.tracker.fallbackReason,
    downloadedBytes: run.tracker.transferred,
    fileSize: run.fileSize,
    errorCode,
  })
}
/** 套在 electron-log 外面：照常写日志，同时让下载记录识别差分是否成功 */
const updaterLogger = {
  info: (...args: unknown[]) => {
    logger.info?.(...args)
    downloadRun?.tracker.observeLog('info', args)
  },
  warn: (...args: unknown[]) => {
    logger.warn?.(...args)
    downloadRun?.tracker.observeLog('warn', args)
  },
  error: (...args: unknown[]) => {
    logger.error?.(...args)
    downloadRun?.tracker.observeLog('error', args)
  },
  debug: (...args: unknown[]) => logger.debug?.(...args),
}
const fail = (error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  writeLog({ lv: 'error', cat: 'updater', msg: 'update_failed', data: { message } })
  const errorCode = updateErrorCode(error)
  // 日志里保留原始说明；显示给用户的（对话框与关于页）按当前界面语言
  publish({
    phase: 'error',
    error: describeMainError(error),
    ...finishCheck('failed', { errorCode }),
    ...finishDownload('failed', errorCode),
  })
}
/**
 * Linux 恢复支持前的渠道版本没有 Linux 元数据，渠道源中对应文件不存在（404）。
 * 这表示该渠道暂无 Linux 版本，按「已是最新」处理；其他错误与 Windows 一致上报。
 */
const failOrUpToDate = (error: unknown) => {
  if (
    state.platform !== 'windows' &&
    (error as { code?: unknown } | null)?.code === 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND'
  ) {
    writeLog({ lv: 'warn', cat: 'updater', msg: 'linux_channel_metadata_missing' })
    publish({
      phase: 'upToDate',
      version: undefined,
      notes: undefined,
      ...emptyProgress,
      ...finishCheck('up_to_date'),
    })
    return
  }
  fail(error)
}
export const getUpdateState = () => state
export const acknowledgeUpdateSave = (id: string, success: boolean, message?: string) =>
  barrier.finish(id, success, message)
export const setUpdatePlaybackState = (playing: boolean) => bridge?.setPlaying(playing)
// 已知新版本时直接打开对应 Release，便于 deb 用户找到同版本安装包。
export const openUpdateDownloadPage = () =>
  shell.openExternal(state.version ? `${releasePage}/tag/v${state.version}` : releasePage)

async function prepareInstall(resume: () => void) {
  if (installing) return
  installing = true
  try {
    while (true) {
      try {
        await barrier.wait()
        publish({ phase: 'installing', error: undefined })
        quitting = true
        resume()
        return
      } catch (error) {
        quitting = false
        fail(error)
        const result = await dialog.showMessageBox({
          type: 'warning',
          message: t('main:update.installIncomplete'),
          detail: state.error,
          buttons: [t('main:update.later'), t('main:update.retryInstall')],
          defaultId: 0,
          cancelId: 0,
        })
        if (result.response !== 1) return
      }
    }
  } finally {
    installing = false
  }
}

export async function autoUpdateInit() {
  if (initialized || !app.isPackaged) return
  initialized = true
  if (process.platform === 'darwin' && process.arch === 'arm64') {
    const loaded = loadSparkleBridge(join(process.resourcesPath, 'sparkle/sparkle.node'))
    if (loaded.available) {
      try {
        bridge = loaded.bridge
        bridge.initialize((event) => {
          if (event === 'prepare-install') void prepareInstall(() => bridge?.resumeInstall())
          if (event === 'error') {
            writeLog({ lv: 'warn', cat: 'updater', msg: 'sparkle_error_reported' })
          }
        })
      } catch (error) {
        bridge = undefined
        fail(error)
      }
    } else fail(new Error(loaded.reason))
    // macOS 关闭主窗口后仍可从菜单更新；必须在 renderer 销毁前保存。
    app.on('browser-window-created', (_, window) => {
      let closing = false
      window.on('close', (event) => {
        if (window !== getMainWindow() || quitting || closing) return
        event.preventDefault()
        if (installing) return
        installing = true
        void barrier
          .wait()
          .then(() => {
            closing = true
            bridge?.setPlaying(false)
            window.close()
          })
          .catch(async (error) => {
            fail(error)
            await dialog.showMessageBox({
              type: 'warning',
              message: t('main:update.closeBlocked'),
              detail: state.error,
            })
          })
          .finally(() => {
            installing = false
          })
      })
    })
    // 官方 postpone 回调不覆盖所有退出方式；普通退出也走同一保存屏障。
    app.on('before-quit', (event) => {
      if (quitting) return
      event.preventDefault()
      if (installing) return
      installing = true
      void barrier
        .wait()
        .then(() => {
          quitting = true
          app.quit()
        })
        .catch(async (error) => {
          fail(error)
          await dialog.showMessageBox({
            type: 'warning',
            message: t('main:update.quitBlocked'),
            detail: state.error,
          })
        })
        .finally(() => {
          installing = false
        })
    })
    return
  }
  if (!usesElectronUpdater()) return
  autoUpdater.logger = updaterLogger
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  let channel: ReturnType<typeof parseReleaseVersion>['channel']
  try {
    channel = parseReleaseVersion(app.getVersion()).channel
  } catch (error) {
    fail(error)
    return
  }
  autoUpdater.setFeedURL({
    provider: 'generic',
    url: updateFeedURL(state.platform === 'windows' ? 'windows' : 'linux', channel),
    // 安装包在 GitHub Release，下载服务器不支持一次请求多个范围（返回 501），
    // 不关掉的话差分下载每次都失败、静默退回完整下载。内置的 GitHub provider 也是这样关的。
    useMultipleRangeRequest: false,
  })
  autoUpdater.channel = channel === 'stable' ? 'latest' : channel
  autoUpdater.allowPrerelease = channel !== 'stable'
  // channel setter 会开启 allowDowngrade，必须在设置渠道后明确关闭。
  autoUpdater.allowDowngrade = false
  autoUpdater.forceDevUpdateConfig = false
  updaterConfigured = true
  autoUpdater.on('error', failOrUpToDate)
  autoUpdater.on('checking-for-update', () => publish({ phase: 'checking', error: undefined }))
  autoUpdater.on('update-available', (info) => {
    pendingFileSize = info.files?.[0]?.size
    publish({
      ...finishCheck('available', { targetVersion: info.version }),
      phase: 'available',
      version: info.version,
      notes: parseReleaseNotes(info.releaseNotes),
    })
    // 发现新版本就在后台下载，下完由页面提示一次；安装仍须用户在关于页点击。
    // 不用 electron-updater 的 autoDownload：走自己的 downloadDesktopUpdate 才能和手动重试共用同一个下载任务。
    // deb（linux-manual）不能应用内替换，downloadDesktopUpdate 内部会直接跳过。
    void downloadDesktopUpdate()
  })
  autoUpdater.on('update-not-available', () => {
    publish({
      phase: 'upToDate',
      version: undefined,
      notes: undefined,
      ...emptyProgress,
      ...finishCheck('up_to_date'),
    })
  })
  autoUpdater.on('download-progress', (progress) => {
    downloadRun?.tracker.observeProgress(progress.transferred)
    publish({
      phase: progress.percent >= 100 ? 'preparing' : 'downloading',
      percent: Math.min(100, Math.max(0, progress.percent)),
      transferred: progress.transferred,
      total: progress.total,
      bytesPerSecond: progress.bytesPerSecond,
    })
  })
  autoUpdater.on('update-downloaded', () => {
    publish({ phase: 'ready', percent: 100, ...finishDownload('success') })
  })
  setTimeout(() => {
    void checkForDesktopUpdates('startup')
  }, 10000).unref()
}

export async function checkForDesktopUpdates(trigger: 'startup' | 'manual' = 'manual') {
  if (!app.isPackaged) {
    publish({ phase: 'error', error: t('main:update.devMode') })
    return state
  }
  if (state.platform === 'mac') {
    if (bridge) bridge.checkForUpdates()
    else {
      const result = await dialog.showMessageBox({
        type: 'warning',
        message: t('main:update.unavailable'),
        detail: t('main:update.unavailableDetail'),
        buttons: [t('common:action.cancel'), t('main:update.openDownloadPage')],
        defaultId: 0,
      })
      if (result.response === 1) await openUpdateDownloadPage()
    }
    return state
  }
  if (
    !usesElectronUpdater() ||
    !updaterConfigured ||
    ['downloading', 'preparing', 'ready', 'installing'].includes(state.phase)
  )
    return state
  if (!checkPromise) {
    checkRun = { trigger, startedAt: Date.now() }
    checkPromise = autoUpdater
      .checkForUpdates()
      .catch(failOrUpToDate)
      .finally(() => {
        checkPromise = undefined
      })
  }
  await checkPromise
  return state
}
export async function downloadDesktopUpdate() {
  if (
    !canInstallInApp() ||
    !updaterConfigured ||
    !['available', 'error'].includes(state.phase) ||
    !state.version
  )
    return state
  if (!downloadPromise) {
    publish({ ...emptyProgress, phase: 'downloading', percent: 0, error: undefined })
    downloadRun = {
      tracker: new UpdateDownloadTracker(),
      startedAt: Date.now(),
      fileSize: pendingFileSize,
    }
    downloadPromise = autoUpdater
      .downloadUpdate()
      .catch(fail)
      .finally(() => {
        downloadPromise = undefined
      })
  }
  await downloadPromise
  return state
}
export async function installDesktopUpdate() {
  if (!canInstallInApp() || !updaterConfigured || state.phase !== 'ready') return
  await prepareInstall(() => autoUpdater.quitAndInstall())
}

let installedNotice:
  Promise<{ version: string; previousVersion: string; notes: string } | null> | undefined
let noticeConsumed = false
export async function getInstalledUpdateNotice() {
  if (!app.isPackaged) return Promise.resolve(null)
  installedNotice ??= (async () => {
    const path = join(app.getPath('userData'), 'last-run-version.json')
    let previous: unknown
    try {
      previous = JSON.parse(await readFile(path, 'utf8')).version
    } catch {
      /* 首次启动没有旧版本。 */
    }
    const current = app.getVersion()
    let notes = ''
    try {
      notes = await readFile(join(process.resourcesPath, 'release-notes.md'), 'utf8')
    } catch {
      /* 没有说明时只显示版本。 */
    }
    await writeFile(path, JSON.stringify({ version: current }), 'utf8')
    return typeof previous === 'string' && isVersionUpgrade(previous, current)
      ? { version: current, previousVersion: previous, notes }
      : null
  })()
  const notice = await installedNotice
  if (noticeConsumed) return null
  noticeConsumed = true
  return notice
}
