import type { PlayerTrackDrop } from '@renderer/services/player-loading/player-drop'
import type { Ref } from 'react'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { useNativeSubtitles } from '@renderer/services/player-runtime'
import { useSetAtom } from 'jotai'
import { useEffect, useImperativeHandle, useRef, useState } from 'react'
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
  const [feedback, setFeedback] = useState<string[]>([])
  useEffect(() => () => pendingRef.current?.abort(), [])
  useEffect(() => {
    if (!feedback.length) return
    const timer = setTimeout(setFeedback, 3500, [])
    return () => clearTimeout(timer)
  }, [feedback])

  useImperativeHandle(ref, () => async (drop: PlayerTrackDrop) => {
    if (drop.kind === 'unsupported') {
      setFeedback([t('home.invalidFormatTitle'), t('home.dropSupport')])
      return
    }
    const { subtitles, danmaku } = drop
    if (pendingRef.current || service.currentState.step !== 'ready') {
      setFeedback([t('home.dropBusy')])
      return
    }
    const controller = new AbortController()
    pendingRef.current = controller
    const session = service.sessionId
    const current = () => !controller.signal.aborted && service.sessionId === session
    const messages: string[] = []
    try {
      // 多份字幕按顺序添加，最后一份成功导入的字幕生效。
      for (const file of subtitles) {
        if (!current()) return
        const message = await importTrack(file)
        if (!message) return
        messages.push(message)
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
        messages.push(result?.message ?? t('home.dropBusy'))
      }
    } finally {
      pendingRef.current = null
      if (current() && messages.length) setFeedback(messages)
    }
  })

  if (!feedback.length) return null
  return (
    <div
      role="status"
      className="player-glass bg-player-popover pointer-events-none absolute top-16 left-1/2 z-50 max-h-1/2 max-w-[80%] -translate-x-1/2 overflow-hidden rounded-lg border border-white/15 px-4 py-2 text-sm wrap-anywhere whitespace-pre-line text-white"
    >
      {feedback.join('\n')}
    </div>
  )
}
