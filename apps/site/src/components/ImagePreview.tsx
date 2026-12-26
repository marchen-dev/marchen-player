import type { MotionStyle } from 'framer-motion'
import type { ReactNode, TouchList } from 'react'
import { m, useReducedMotion } from 'framer-motion'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { format, useI18n } from '../i18n'

interface Props {
  title: string
  className?: string
  style?: MotionStyle
  disabled?: boolean
  children: ReactNode
}

export function ImagePreview({ title, className, style, disabled, children }: Props) {
  const {
    messages: { site },
  } = useI18n()
  const [source, setSource] = useState<HTMLImageElement | null>(null)
  return (
    <>
      <m.button
        type="button"
        disabled={disabled}
        className={className}
        style={style}
        aria-label={format(site.preview, { title })}
        aria-haspopup="dialog"
        onClick={(event) => {
          const image = event.currentTarget.querySelector<HTMLImageElement>(
            'img:not([aria-hidden="true"])',
          )
          if (image?.naturalWidth) setSource(image)
        }}
      >
        {children}
      </m.button>
      {source &&
        createPortal(
          <PreviewDialog source={source} title={title} dismiss={() => setSource(null)} />,
          document.body,
        )}
    </>
  )
}

function gesture(touches: TouchList) {
  const a = touches[0]
  if (!a) return null
  const b = touches[1] ?? a
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  }
}

function PreviewDialog({
  source,
  title,
  dismiss,
}: {
  source: HTMLImageElement
  title: string
  dismiss: () => void
}) {
  const {
    messages: { site },
  } = useI18n()
  const reduced = useReducedMotion()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const imageRef = useRef<HTMLImageElement>(null)
  const previousRef = useRef<ReturnType<typeof gesture>>(null)
  const zoomRef = useRef({ scale: 1, x: 0, y: 0 })
  const movedRef = useRef(false)

  useLayoutEffect(() => {
    const modal = dialogRef.current!
    const photo = imageRef.current!
    const root = document.documentElement
    const overflow = root.style.overflow
    root.style.overflow = 'hidden'
    modal.showModal()
    const from = source.getBoundingClientRect()
    const to = photo.getBoundingClientRect()
    const x = from.left + from.width / 2 - to.left - to.width / 2
    const y = from.top + from.height / 2 - to.top - to.height / 2
    modal.style.setProperty('--origin', `translate(${x}px,${y}px) scale(${from.width / to.width})`)
    modal.classList.add('entering')
    return () => {
      modal.close()
      root.style.overflow = overflow
    }
  }, [source])

  function close() {
    const modal = dialogRef.current!
    if (modal.classList.contains('leaving')) return
    if (reduced) return dismiss()
    const photo = imageRef.current!
    const start = getComputedStyle(photo).transform
    modal.classList.add('leaving')
    photo.animate([{ transform: start }, { transform: 'var(--origin)' }], {
      duration: 200,
      easing: 'ease-in-out',
      fill: 'forwards',
    }).onfinish = dismiss
  }

  function move(touches: TouchList) {
    const start = previousRef.current
    const next = gesture(touches)
    if (!start || !next) return
    const old = zoomRef.current
    if (!start.distance && old.scale === 1) return
    previousRef.current = next
    movedRef.current = true
    const photo = imageRef.current!
    const modal = dialogRef.current!
    const scale = start.distance
      ? Math.min(5, Math.max(1, (old.scale * next.distance) / start.distance))
      : old.scale
    // 缩放时保持两指中点下的内容不动，拖动范围限制在图片边缘。
    function offset(before: number, after: number, value: number, size: number, viewport: number) {
      const limit = Math.max(0, (size * scale - viewport) / 2)
      const position = after - viewport / 2 - ((before - viewport / 2 - value) * scale) / old.scale
      return Math.max(-limit, Math.min(limit, position))
    }
    const x = offset(start.x, next.x, old.x, photo.offsetWidth, modal.clientWidth)
    const y = offset(start.y, next.y, old.y, photo.offsetHeight, modal.clientHeight)
    zoomRef.current = { scale, x, y }
    photo.style.transform = `translate(${x}px,${y}px) scale(${scale})`
  }

  return (
    <dialog
      ref={dialogRef}
      className="image-preview"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onClick={(event) => {
        if (!movedRef.current && event.target === event.currentTarget) close()
      }}
      onTouchStart={(event) => {
        movedRef.current = event.touches.length > 1
        previousRef.current = gesture(event.touches)
      }}
      onTouchMove={(event) => move(event.touches)}
      onTouchEnd={(event) => {
        previousRef.current = gesture(event.touches)
      }}
    >
      <img
        ref={imageRef}
        src={source.currentSrc}
        alt={title}
        width={source.naturalWidth}
        height={source.naturalHeight}
        draggable={false}
      />
      <button type="button" aria-label={site.close} onClick={close}>
        <i className="icon-[mingcute--close-line]" />
      </button>
    </dialog>
  )
}
