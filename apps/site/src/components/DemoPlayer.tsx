import type { RefObject } from 'react'
import type { DemoClose } from '../telemetry/contracts'
import { playerForSite, SAMPLE_EMBED } from '@marchen-dev/shared/sample-embed'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { useI18n } from '../i18n'
import { PLAYER_URL } from '../lib/release'
import { track, trackWeb } from '../telemetry'

export function DemoPlayer({
  demoId,
  anchor,
  close,
}: {
  demoId: string
  anchor: RefObject<HTMLElement | null>
  close: () => void
}) {
  const {
    language,
    messages: { demo, site },
  } = useI18n()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const frameRef = useRef<HTMLIFrameElement>(null)
  const [status, setStatus] = useState<'waiting' | 'ready' | 'failed'>('waiting')
  const [attempt, setAttempt] = useState(1)
  const [openedAt] = useState(() => performance.now())
  const origin = playerForSite(window.location.origin) ?? new URL(PLAYER_URL).origin
  const closingRef = useRef(false)
  const exit = (reason: DemoClose) => {
    if (closingRef.current) return
    closingRef.current = true
    track('site_demo_closed', {
      demo_id: demoId,
      attempt,
      reason,
      duration_ms: Math.round(performance.now() - openedAt),
    })
    const dialog = dialogRef.current!
    frameRef.current?.removeAttribute('src')
    const finish = () => {
      dialog.close()
      close()
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish()
    dialog.classList.add('leaving')
    window.setTimeout(finish, 260)
  }
  useEffect(() => {
    const dialog = dialogRef.current!
    const rect = anchor.current!.getBoundingClientRect()
    const root = document.documentElement
    const previous = root.style.overflow
    root.style.overflow = 'hidden'
    dialog.showModal()
    const box = dialog.getBoundingClientRect()
    dialog.style.setProperty(
      '--from',
      `translate(${rect.left + rect.width / 2 - box.left - box.width / 2}px,${rect.top + rect.height / 2 - box.top - box.height / 2}px) scale(${rect.width / box.width},${rect.height / box.height})`,
    )
    return () => {
      root.style.overflow = previous
      dialog.close()
    }
  }, [anchor])
  const onPlayerClose = useEffectEvent(() => exit('player'))
  useEffect(() => {
    const frame = frameRef.current!
    const started = performance.now()
    let settled = false
    const timing = () => ({
      demo_id: demoId,
      attempt,
      duration_ms: Math.round(performance.now() - started),
    })
    const fail = (reason: 'timeout' | 'unavailable') => {
      if (settled || closingRef.current) return
      settled = true
      track('site_demo_failed', { ...timing(), reason })
      frame.removeAttribute('src')
      setStatus('failed')
    }
    const timer = window.setTimeout(fail, 15000, 'timeout')
    const receive = (event: MessageEvent) => {
      if (closingRef.current || event.origin !== origin || event.source !== frame.contentWindow)
        return
      if (event.data === SAMPLE_EMBED.close) return onPlayerClose()
      if (settled) return
      if (event.data === SAMPLE_EMBED.unavailable) {
        clearTimeout(timer)
        fail('unavailable')
        return
      }
      if (event.data !== SAMPLE_EMBED.ready) return
      clearTimeout(timer)
      settled = true
      track('site_demo_ready', timing())
      setStatus('ready')
      frame.contentWindow?.postMessage(SAMPLE_EMBED.start, origin)
      frame.focus()
    }
    window.addEventListener('message', receive)
    // 先绑定监听，再导航，避免命中浏览器缓存时错过就绪通知。
    frame.src = `${origin}/?embed=sample&lang=${language}&demo_id=${demoId}&attempt=${attempt}#/player`
    return () => {
      window.removeEventListener('message', receive)
      clearTimeout(timer)
    }
  }, [origin, language, attempt, demoId])
  return (
    <dialog
      ref={dialogRef}
      className="cinema"
      aria-label={demo.watch}
      onCancel={(event) => {
        event.preventDefault()
        exit('escape')
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) exit('backdrop')
      }}
    >
      <div className="cinema-inner">
        <div className="cinema-bar">
          <strong>Marchen</strong>
          <a
            className="out"
            target="_blank"
            rel="noopener noreferrer"
            href={PLAYER_URL}
            onClick={() => trackWeb('demo')}
          >
            {site.webLink}
          </a>
          <button onClick={() => exit('button')} aria-label={site.close}>
            <i className="icon-[mingcute--close-line]" />
          </button>
        </div>
        <div className="screen">
          <iframe
            key={attempt}
            title={demo.watch}
            ref={frameRef}
            allow="fullscreen; autoplay; picture-in-picture; clipboard-write"
          />
          {status !== 'ready' && (
            <div role="status">
              {status === 'waiting' ? (
                demo.loading
              ) : (
                <>
                  {demo.failed}
                  <button
                    onClick={() => {
                      track('site_demo_retried', { demo_id: demoId, attempt: attempt + 1 })
                      setStatus('waiting')
                      setAttempt((n) => n + 1)
                    }}
                  >
                    {demo.retry}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </dialog>
  )
}
