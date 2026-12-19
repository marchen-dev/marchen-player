import type { createShowcase } from '../demo/runtime'
import type { SiteToastDetail } from '../shims/toast'
import { useInView, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { format, useI18n } from '../i18n'
import { SITE_TOAST_EVENT } from '../shims/toast'
import { DemoPlayer } from './DemoPlayer'

export function DanmakuDemo() {
  const {
    messages: { site, demo },
  } = useI18n()
  const ref = useRef<HTMLElement>(null)
  const [showcase, setShowcase] = useState<ReturnType<typeof createShowcase> | null>(null)
  const visible = useInView(ref)
  const near = useInView(ref, { once: true, margin: '150px' })
  const reduced = useReducedMotion()
  const [open, setOpen] = useState(false)
  const [paused, setPaused] = useState(false)
  const [notice, setNotice] = useState('')
  const active = visible && !open && !paused
  useEffect(() => {
    if (!near) return
    let disposed = false
    let instance: ReturnType<typeof createShowcase> | undefined
    let timer: ReturnType<typeof setTimeout>
    function show(message: string) {
      clearTimeout(timer)
      setNotice(message)
      timer = setTimeout(setNotice, 1700, '')
    }
    const toast = (event: Event) => show((event as CustomEvent<SiteToastDetail>).detail.title ?? '')

    window.addEventListener(SITE_TOAST_EVENT, toast)

    void import('../demo/runtime').then(({ createShowcase }) => {
      if (disposed) return
      const bands = Array.from(ref.current!.querySelectorAll<HTMLElement>('.stream'))
      instance = createShowcase(bands, demo.lines, (text) => show(format(demo.blocked, { text })))
      setShowcase(instance)
    })
    return () => {
      disposed = true
      window.removeEventListener(SITE_TOAST_EVENT, toast)
      instance?.dispose()
      clearTimeout(timer)
    }
  }, [near, demo])
  useEffect(() => {
    const sync = () => showcase?.run(active && !document.hidden && !reduced)
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [active, reduced, showcase])
  return (
    <section ref={ref} id="demo" className="panel demo">
      <div className="stream upper" aria-hidden />
      <div className="stream lower" aria-hidden />
      <h2>{site.headline}</h2>
      <p>{site.lead}</p>
      <div className="demo-action">
        <button className="watch" onClick={() => setOpen(true)}>
          <i className="icon-[mingcute--play-fill]" />
          {demo.watch}
        </button>
        <div className="demo-notice" role="status">
          {notice}
        </div>
      </div>
      {!reduced && (
        <button
          className="freeze"
          aria-label={paused ? demo.resume : demo.pause}
          title={paused ? demo.resume : demo.pause}
          onClick={() => setPaused((value) => !value)}
        >
          <i className={paused ? 'icon-[mingcute--play-fill]' : 'icon-[mingcute--pause-fill]'} />
        </button>
      )}
      {open && <DemoPlayer anchor={ref} close={() => setOpen(false)} />}
    </section>
  )
}
