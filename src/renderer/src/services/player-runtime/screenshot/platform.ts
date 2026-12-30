import { isUserError, UserError } from '@marchen-dev/shared/errors'
import { ipcClient } from '@renderer/lib/client'
import { t } from '@renderer/lib/i18n'
import { getStorageNS } from '@renderer/lib/ns'
import { isWeb } from '@renderer/lib/utils'

/**
 * 截图的剪贴板与保存在 Electron 与 Web 上的差异。
 *
 * 剪贴板：Electron 经主进程写入，不受页面焦点限制；Web 用 ClipboardItem，
 * 必须在用户手势（按键、点击）内同步发起，所以接收的是 Promise，编码可以之后完成。
 * 保存：每次都让用户选位置。Electron 弹系统对话框并记住上次目录；
 * Web 用 showSaveFilePicker，不支持时退回浏览器下载。
 */
export interface ScreenshotPlatform {
  writeClipboard: (png: Promise<Blob>) => Promise<void>
  /** saved：已写入用户选的位置；downloaded：交给浏览器下载；canceled：用户取消 */
  save: (png: Blob, fileName: string) => Promise<'saved' | 'downloaded' | 'canceled'>
}

/** 上次保存截图的目录（Electron）。是状态不是偏好，重置应用时随 localStorage 一并清除 */
const LAST_DIRECTORY_KEY = getStorageNS('screenshot-last-directory')

const readLastDirectory = () => {
  try {
    return localStorage.getItem(LAST_DIRECTORY_KEY) ?? undefined
  } catch {
    return undefined
  }
}

const rememberDirectory = (filePath: string) => {
  // 主进程返回的是本机路径，Windows 用反斜杠，其余用斜杠
  const index = Math.max(filePath.lastIndexOf('/'), filePath.lastIndexOf('\\'))
  if (index <= 0) return
  try {
    localStorage.setItem(LAST_DIRECTORY_KEY, filePath.slice(0, index))
  } catch {}
}

const toBytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

const clipboardError = (cause: unknown) =>
  isUserError(cause)
    ? cause
    : new UserError('screenshot.clipboard_failed', '截图写入剪贴板失败', undefined, { cause })

const electronPlatform: ScreenshotPlatform = {
  writeClipboard: async (png) => {
    try {
      await ipcClient!.player.writeScreenshotToClipboard({ data: await toBytes(await png) })
    } catch (error) {
      throw clipboardError(error)
    }
  },
  save: async (png, fileName) => {
    const result = await ipcClient!.player.saveScreenshot({
      data: await toBytes(png),
      fileName,
      directory: readLastDirectory(),
    })
    if (!result) return 'canceled'
    rememberDirectory(result.path)
    return 'saved'
  },
}

interface SaveFilePickerWindow {
  showSaveFilePicker?: (options: {
    suggestedName?: string
    id?: string
    startIn?: string
    types?: Array<{ description: string, accept: Record<string, string[]> }>
  }) => Promise<{
    createWritable: () => Promise<{ write: (data: Blob) => Promise<void>, close: () => Promise<void> }>
  }>
}

const downloadBlob = (png: Blob, fileName: string) => {
  const url = URL.createObjectURL(png)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  // 给浏览器一点时间开始下载再撤销地址
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

const webPlatform: ScreenshotPlatform = {
  writeClipboard: async (png) => {
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined')
        throw new Error('浏览器不支持写入图片到剪贴板')
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
    } catch (error) {
      throw clipboardError(error)
    }
  },
  save: async (png, fileName) => {
    const picker = (window as SaveFilePickerWindow).showSaveFilePicker
    if (!picker) {
      downloadBlob(png, fileName)
      return 'downloaded'
    }
    let handle: Awaited<ReturnType<typeof picker>>
    try {
      // id 让浏览器为截图单独记住上次的目录
      handle = await picker({
        suggestedName: fileName,
        id: 'marchen-screenshot',
        startIn: 'pictures',
        types: [{ description: t('player:screenshot.fileType'), accept: { 'image/png': ['.png'] } }],
      })
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'canceled'
      throw new UserError('screenshot.save_failed', '打开保存对话框失败', undefined, { cause: error })
    }
    try {
      const writable = await handle.createWritable()
      await writable.write(png)
      await writable.close()
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError')
        throw new UserError('screenshot.save_permission', '没有权限写入所选位置', undefined, {
          cause: error,
        })
      throw new UserError('screenshot.save_failed', '截图写入文件失败', undefined, { cause: error })
    }
    return 'saved'
  },
}

export const screenshotPlatform: ScreenshotPlatform = isWeb ? webPlatform : electronPlatform
