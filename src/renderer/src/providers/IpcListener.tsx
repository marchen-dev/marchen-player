import { RELEASE_REPOSITORY } from '@marchen-dev/shared/update-policy'
import { openFeedbackDialog } from '@renderer/atoms/feedback'
import { desktopUpdateAtom } from '@renderer/atoms/progress'
import { appSettingAtom } from '@renderer/atoms/settings/app'
import { jotaiStore } from '@renderer/atoms/store'
import { windowFullscreenAtom, WindowState, windowStateAtom } from '@renderer/atoms/window'
import { useSettingModal } from '@renderer/components/modules/settings/hooks'
import { ToastAction } from '@renderer/components/ui/toast/toast'
import { toast } from '@renderer/components/ui/toast/use-toast'
import { pickVideoPath, useOpenPlayer } from '@renderer/features/player/navigation/playback'
import { handlers, ipcClient } from '@renderer/lib/client'
import { t } from '@renderer/lib/i18n'
import { isWindows } from '@renderer/lib/utils'
import { DownloadObserver } from '@renderer/page/downloads/observer'
import { getPlayerLoadingService } from '@renderer/services/player-loading/index'
import { preparePlayerUpdate } from '@renderer/services/player-runtime/update-preparation'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import {
  observeDesktopUpdate,
  reportDesktopUpdateApplied,
} from '@renderer/services/telemetry/updates'
import { useEffect, useEffectEvent } from 'react'

export const IpcListener = () => {
  const showModal = useSettingModal()
  useEffect(() => {
    if (!isWindows) return
    let last: boolean | undefined
    const sync = () => {
      const enabled = jotaiStore.get(appSettingAtom).windowsInstallOnQuit
      if (last === enabled) return
      last = enabled
      void ipcClient?.app.setInstallOnQuit({ enabled }).catch((error) => {
        last = undefined
        reportOperationalError('ipc', 'settings.install_on_quit', error)
      })
    }
    sync()
    return jotaiStore.sub(appSettingAtom, sync)
  }, [])
  const openPlayer = useOpenPlayer()
  const importVideo = useEffectEvent(async (path?: string) => {
    const service = getPlayerLoadingService()
    if (path) {
      if (openPlayer(undefined, true)) service.loadFromPath(path)
      return
    }
    const selected = await pickVideoPath(openPlayer)
    if (selected) service.loadFromPath(selected)
  })
  useEffect(() => {
    const unlisten = [
      handlers?.prepareUpdate.listen((id) => {
        void preparePlayerUpdate()
          .then(
            () => ipcClient?.app.updateSaved({ id, success: true }),
            () =>
              ipcClient?.app.updateSaved({
                id,
                success: false,
                message: t('app:update.saveFailed'),
              }),
          )
          .catch(console.error)
      }),
      handlers?.desktopUpdate.listen((state) => {
        const old = jotaiStore.get(desktopUpdateAtom)
        if (!old || state.revision > old.revision) jotaiStore.set(desktopUpdateAtom, state)
      }),
      handlers?.showSetting.listen((section) => {
        // 防止关闭窗口过程中，再次打开窗口，导致窗口无法打开
        const timeoutId = setTimeout(() => {
          showModal(section)
        }, 10)
        return () => clearTimeout(timeoutId)
      }),

      handlers?.openFeedback.listen(() => openFeedbackDialog({ source: 'menu' })),
      handlers?.importAnime.listen((params) => {
        void importVideo(params?.path).catch((error) =>
          reportOperationalError('player', 'menu.import', error, true),
        )
      }),
      handlers?.windowAction.listen((action) => {
        switch (action) {
          case 'enter-full-screen': {
            jotaiStore.set(windowFullscreenAtom, true)
            break
          }
          case 'leave-full-screen': {
            jotaiStore.set(windowFullscreenAtom, false)
            break
          }
          case 'maximize': {
            jotaiStore.set(windowStateAtom, WindowState.MAXIMIZED)
            break
          }
          case 'unmaximize': {
            jotaiStore.set(windowStateAtom, WindowState.NORMAL)
            break
          }
        }
      }),
    ]

    // 所有监听注册完成后才领取系统文件打开请求。
    void ipcClient?.app.fileOpenReady().catch(console.error)

    void ipcClient?.app
      .getInstalledUpdate()
      .then((notice) => {
        if (notice) reportDesktopUpdateApplied(notice.previousVersion, notice.version)
        if (notice)
          toast({
            title: t('app:update.updatedTitle', { version: notice.version }),
            // 完整 Markdown 留在对应版本的发布页，避免长篇原文挤满通知。
            description: t('app:update.updatedDescription'),
            action: (
              <ToastAction altText={t('app:update.viewNotesAlt')} asChild>
                <a
                  href={`https://github.com/${RELEASE_REPOSITORY}/releases/tag/v${encodeURIComponent(notice.version)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t('app:update.viewNotes')}
                </a>
              </ToastAction>
            ),
            duration: 10000,
          })
      })
      .catch(console.error)
    void ipcClient?.app
      .getUpdateState()
      .then((state) => {
        const old = jotaiStore.get(desktopUpdateAtom)
        if (!old || state.revision > old.revision) jotaiStore.set(desktopUpdateAtom, state)
      })
      .catch(console.error)
    // 更新埋点：主进程把检查 / 下载结果随状态推过来，按编号去重后上报
    const unsubscribeUpdate = jotaiStore.sub(desktopUpdateAtom, () =>
      observeDesktopUpdate(jotaiStore.get(desktopUpdateAtom)),
    )
    return () => {
      unlisten?.forEach((fn) => fn?.())
      unsubscribeUpdate()
    }
  }, [showModal])
  return <DownloadObserver />
}
