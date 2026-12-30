import { noticeControllerRectAtom } from '@renderer/atoms/player-toast'
import { noticeBottom } from '@renderer/features/player/toast/placement'
import { useAtomValue } from 'jotai'
import { useLayoutEffect, useState } from 'react'

export const cornerMotion =
  'transition-[bottom] duration-200 ease-out motion-reduce:transition-none'
export const toastSurface =
  'no-drag-region player-glass bg-player-popover flex min-h-11 items-center gap-2.5 rounded-xl border border-white/15 px-3.5 py-2 text-sm leading-5 text-[color:var(--player-fg,inherit)] shadow-lg'

export function useNoticePlacement<T extends HTMLElement>(enabled = true) {
  const controller = useAtomValue(noticeControllerRectAtom)
  const [element, setElement] = useState<T | null>(null)
  useLayoutEffect(() => {
    if (!enabled || !element) return
    const measure = () => {
      const bottom = noticeBottom(
        { width: window.innerWidth, height: window.innerHeight },
        { width: element.offsetWidth, height: element.offsetHeight },
        controller,
      )
      element.style.bottom = `${bottom}px`
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      element.style.removeProperty('bottom')
    }
  }, [controller, element, enabled])
  return setElement
}
