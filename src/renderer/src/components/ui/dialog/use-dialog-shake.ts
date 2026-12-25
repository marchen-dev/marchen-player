import type { RefObject } from 'react'
import { useRef } from 'react'

export function useDialogShake(ref?: RefObject<HTMLDivElement | null>) {
  const localRef = useRef<HTMLDivElement>(null)
  const shellRef = ref ?? localRef
  const highlightRef = useRef<Animation | null>(null)

  const remindToClose = () => {
    const shell = shellRef.current
    if (!shell || highlightRef.current?.playState === 'running') return

    const close = shell.querySelector('[data-dialog-close]')
    if (!close) return
    const active = {
      backgroundColor: 'hsl(var(--border))',
      color: 'hsl(var(--foreground))',
    }
    highlightRef.current = close.animate([active, { ...active, offset: 0.55 }, {}], 420)
    // 叠加位移，保留 Dialog 的百分比居中和设置的进出场动画。
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shell.animate(
        { translate: ['0px', '-5px', '4px', '-2px', '0px'] },
        { duration: 240, composite: 'add' },
      )
    }
  }

  return { shellRef, remindToClose }
}
