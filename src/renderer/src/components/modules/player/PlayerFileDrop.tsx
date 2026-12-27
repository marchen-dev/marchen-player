import type { ImportOutcome } from '@renderer/features/player/toast/import-notice'
import type { PlayerTrackDrop } from '@renderer/services/player-loading/player-drop'
import type { Ref } from 'react'
import { playerToast } from '@renderer/atoms/player-toast'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { importNotice } from '@renderer/features/player/toast/import-notice'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { useNativeSubtitles } from '@renderer/services/player-runtime'
import { useSetAtom } from 'jotai'
import { useEffect, useImperativeHandle, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { addDanmakuFile } from './add-danmaku-file'

export type PlayerDropHandler = (drop: PlayerTrackDrop) => void

/** 只在播放会话内接收任务，反馈留在全屏容器内。 */
export function PlayerFileDrop({ ref }: { ref?: Ref<PlayerDropHandler> }) {
  const { importTrack } = useNativeSubtitles()
  const service = usePlayerLoadingService()
  const setSettings = useSetAtom(playerSettingAtom)
  const { t } = useTranslation('player')
  const pendingRef = useRef<AbortController | null>(null)
  useEffect(() => () => pendingRef.current?.abort(), [])

  useImperativeHandle(ref, () => async (drop: PlayerTrackDrop) => {
    if (drop.kind === 'unsupported') {
      playerToast.push({ key: 'drop', kind: 'error', message: t('home.dropSupport') })
      return
    }
    const { subtitles, danmaku } = drop
    if (pendingRef.current || service.currentState.step !== 'ready') {
      return
    }
    const controller = new AbortController()
    pendingRef.current = controller
    const session = service.sessionId
    const current = () => !controller.signal.aborted && service.sessionId === session
    const results: ImportOutcome[] = []
    try {
      // 多份字幕按顺序添加，最后一份成功导入的字幕生效。
      for (const file of subtitles) {
        if (!current()) return
        const result = await importTrack(file)
        if (!result) return
        results.push(result)
      }
      for (const file of danmaku) {
        if (!current()) return
        const result = await addDanmakuFile(file, controller.signal)
        if (!current()) return
        if (result?.imported) {
          setSettings((settings) =>
            settings.enableDanmaku ? settings : { ...settings, enableDanmaku: true },
          )
        }
        if (result) results.push(result)
      }
    } finally {
      pendingRef.current = null
      const notice = current() && importNotice(results)
      if (notice) playerToast.push(notice)
    }
  })

  return null
}
