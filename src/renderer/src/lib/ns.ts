import { toast } from '@renderer/components/ui/toast'
import { db } from '@renderer/database/db'
import { telemetry } from '@renderer/services/telemetry'
import { opfsAssetStore } from '@renderer/services/translation/assets/store'

import { ipcClient } from './client'
import { t } from './i18n'
import { isWeb } from './utils'

const ns = 'marchen'
export const getStorageNS = (key: string) => `${ns}:${key}`

export const clearStorage = () => {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key && key.startsWith(ns)) {
      localStorage.removeItem(key)
    }
  }
}

/**
 * Web 重置后刷新页面，「重置成功」提示要在刷新后才显示。
 * localStorage 已被清空，用 sessionStorage（同一标签页内跨刷新保留）传递这个一次性标记。
 */
const RESET_NOTICE_KEY = getStorageNS('reset-notice')

export const resetApp = async () => {
  await telemetry.reset()
  // 弹幕翻译的引擎与模型存在浏览器私有文件系统里，不随 localStorage / IndexedDB 一起清掉，
  // 两端都在这里显式删除；失败不阻断重置。
  await opfsAssetStore.clear().catch(() => {})
  if (isWeb) {
    localStorage.clear()
    await db.deleteDatabase()
    // 数据库已关闭，必须立即刷新：留给用户继续操作的空档里，读写播放记录都会失败
    try {
      sessionStorage.setItem(RESET_NOTICE_KEY, '1')
    } catch {
      // 存不了标记只是少一条提示，不影响重置
    }
    window.location.reload()
    return
  }
  ipcClient?.app.windowAction({ action: 'reset' })
}

/** Web 重置刷新后显示一次「重置成功」；挂载时调用 */
export const showResetNoticeIfNeeded = () => {
  if (!isWeb) return
  try {
    if (sessionStorage.getItem(RESET_NOTICE_KEY) !== '1') return
    sessionStorage.removeItem(RESET_NOTICE_KEY)
  } catch {
    return
  }
  toast({
    title: t('app:reset.successTitle'),
    description: t('app:reset.successDescription'),
  })
}
