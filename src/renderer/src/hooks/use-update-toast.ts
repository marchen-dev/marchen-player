import { desktopUpdateAtom } from '@renderer/atoms/progress'
import { appSettingAtom } from '@renderer/atoms/settings/app'
import { useSettingModal } from '@renderer/components/modules/settings/hooks'
import { ToastAction } from '@renderer/components/ui/toast/toast'
import { toast } from '@renderer/components/ui/toast/use-toast'
import { t } from '@renderer/lib/i18n'
import { useAtomValue } from 'jotai'
import { createElement, useEffect, useRef } from 'react'

/** 仅需手动安装时提示一次。切换设置不补发提示。 */
export function useUpdateToast() {
  const state = useAtomValue(desktopUpdateAtom)
  const { windowsInstallOnQuit } = useAtomValue(appSettingAtom)
  const dismissRef = useRef<(() => void) | undefined>(undefined)
  const notifiedRef = useRef<string | undefined>(undefined)
  const showSettings = useSettingModal()
  useEffect(() => {
    const silent = state?.platform === 'windows' && windowsInstallOnQuit
    if (silent) dismissRef.current?.()
    if (
      (state?.platform !== 'windows' && state?.platform !== 'linux') ||
      state.phase !== 'ready' ||
      notifiedRef.current === state.version
    )
      return
    notifiedRef.current = state.version
    if (silent) return
    dismissRef.current = toast({
      title: t('app:update.readyTitle'),
      description: t('app:update.readyDescription'),
      action: createElement(
        ToastAction,
        { altText: t('app:update.view'), onClick: () => showSettings('about') },
        t('app:update.view'),
      ),
    }).dismiss
  }, [state, showSettings, windowsInstallOnQuit])
}
