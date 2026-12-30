import { SAMPLE_EMBED } from '@marchen-dev/shared/sample-embed'
import {
  usePlayerLoadingSelector,
  usePlayerLoadingService,
} from '@renderer/services/player-loading/hooks'
import { isSampleAvailable, playSample } from '@renderer/services/sample/play'
import { useEffect } from 'react'
import { VideoProvider } from '../loading/PlayerProvider'
import { NativePlayer } from '../NativePlayer'

/** 沿用正式播放与加载失败界面，不挂载首页、文件拖入和推广入口。 */
export function EmbeddedSample({ host }: { host: string }) {
  const service = usePlayerLoadingService()
  const hash = usePlayerLoadingSelector((s) =>
    s.step === 'ready' || s.step === 'reloading' ? s.video.hash : null,
  )
  useEffect(() => {
    let started = false
    const close = () => window.parent.postMessage(SAMPLE_EMBED.close, host)
    const onMessage = (e: MessageEvent) => {
      if (
        started ||
        e.source !== window.parent ||
        e.origin !== host ||
        e.data !== SAMPLE_EMBED.start
      )
        return
      started = true
      playSample()
    }
    // 设置侧栏、对话框和原生全屏优先消费 Escape。
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key !== 'Escape' ||
        e.repeat ||
        e.defaultPrevented ||
        document.querySelector(
          '[role="dialog"],[role="alertdialog"],[data-player-settings-panel],[role="menu"],[role="listbox"]',
        )
      )
        return
      e.preventDefault()
      if (document.fullscreenElement) {
        void document.exitFullscreen()
        return
      }
      close()
    }
    const sub = service.state$.subscribe((state) => {
      if (started && state.step === 'idle') close()
    })
    window.addEventListener('message', onMessage)
    window.addEventListener('keydown', onKey, true)
    window.parent.postMessage(
      isSampleAvailable() ? SAMPLE_EMBED.ready : SAMPLE_EMBED.unavailable,
      host,
    )
    return () => {
      sub.unsubscribe()
      window.removeEventListener('message', onMessage)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [host, service])
  return (
    <main data-embedded-sample className="relative grid h-dvh w-full place-items-center">
      <VideoProvider>{hash && <NativePlayer key={hash} />}</VideoProvider>
    </main>
  )
}
