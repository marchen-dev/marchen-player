import { handlers, ipcClient } from '@renderer/lib/client'
import { hasErrorCode } from '@renderer/lib/errors'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { getPlayerLoadingService } from '../player-loading'
import { LinkImportController } from './link-import'

let instance: LinkImportController | undefined
export function getLinkImportController() {
  return (instance ??= createLinkImportController())
}

/** 弹窗独立持有导入任务，取消时不影响设置面板的后台导入。 */
export function createLinkImportController() {
  if (!ipcClient || !handlers) throw new Error('链接导入仅支持桌面端')
  const ipc = ipcClient.danmaku
  const events = handlers.danmakuImportProgress
  return new LinkImportController(
    getPlayerLoadingService(),
    {
      identify: (url) => ipc.identify({ url }),
      fetch: (requestId, url) => ipc.importLink({ requestId, url }),
      cancel: (requestId) => ipc.cancelImport({ requestId }),
      listen: (callback) => events.listen(callback),
    },
    (error) => reportLinkFailure('danmaku_link_import', error),
  )
}

export function reportLinkFailure(
  operation: 'danmaku_link_preview' | 'danmaku_link_import',
  error: unknown,
) {
  if (hasErrorCode(error, 'danmakuLink.cancelled')) return
  const expected = ['unsupported_url', 'invalid_url', 'duplicate', 'busy'].some((code) =>
    hasErrorCode(error, `danmakuLink.${code}`),
  )
  reportOperationalError('player', operation, error, expected)
}
if (import.meta.hot) import.meta.hot.dispose(() => instance?.dispose())
