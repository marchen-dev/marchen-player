import type { MouseEvent, PointerEvent as ReactPointerEvent } from 'react'
import { useEffect, useRef } from 'react'

interface Slide {
  threshold?: number
  preview: (dx: number, dy: number) => void
  finish: (commit: boolean) => void
}

/** 点击仍交给原控件。越过阈值才接管拖动，吃掉松手后浏览器合成的那一次点击。 */
export function usePointerSlide(start: (button: HTMLButtonElement) => Slide | undefined) {
  const cancelRef = useRef<(() => void) | null>(null)
  const suppressClickRef = useRef(false)
  useEffect(() => () => cancelRef.current?.(), [])

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0 || event.ctrlKey || cancelRef.current) return
    suppressClickRef.current = false
    const button = (event.target as Element).closest('button')
    if (!button || button.disabled || !event.currentTarget.contains(button)) return
    const slide = start(button)
    if (!slide) return
    const { clientX, clientY, pointerId } = event
    const listeners = new AbortController()
    const { signal } = listeners
    let dragging = false

    const finish = (released: boolean) => {
      listeners.abort()
      cancelRef.current = null
      suppressClickRef.current = dragging || !released
      if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId)
      if (dragging) slide.finish(released)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return
      const dx = e.clientX - clientX
      const dy = e.clientY - clientY
      if (!dragging && Math.hypot(dx, dy) < (slide.threshold ?? 5)) return
      dragging = true
      slide.preview(dx, dy)
    }
    const abort = () => finish(false)
    button.setPointerCapture(pointerId)
    cancelRef.current = abort
    button.addEventListener('pointermove', move, { signal })
    button.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== pointerId) return
        move(e)
        finish(true)
      },
      { signal },
    )
    for (const type of ['pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(
        type,
        (e) => {
          if (e.pointerId === pointerId) abort()
        },
        { signal },
      )
    }
    window.addEventListener('blur', abort, { signal })
    window.addEventListener('resize', abort, { signal })
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        abort()
      },
      { signal, capture: true },
    )
  }

  function onClickCapture(event: MouseEvent<HTMLElement>) {
    if (!suppressClickRef.current || event.detail === 0) return
    suppressClickRef.current = false
    event.preventDefault()
    event.stopPropagation()
  }
  return { onPointerDown, onClickCapture }
}
