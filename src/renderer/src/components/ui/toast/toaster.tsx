'use client'

import {
  globalToastOpenAtom,
  playerToastBusyAtom,
  playerToastRootAtom,
} from '@renderer/atoms/player-toast'
import {
  cornerMotion,
  toastSurface,
  useNoticePlacement,
} from '@renderer/components/modules/player/toast/use-notice-placement'
import { cn } from '@renderer/lib/utils'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { useAtomValue, useSetAtom } from 'jotai'
import { useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'

import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from './toast'
import { useToast } from './use-toast'

export function Toaster() {
  const { toasts } = useToast()
  const isPlaying = usePlayerLoadingSelector((s) => s.step === 'ready' || s.step === 'reloading')
  const root = useAtomValue(playerToastRootAtom)
  const viewport = useNoticePlacement<HTMLOListElement>(isPlaying && toasts.length > 0)
  const busy = useAtomValue(playerToastBusyAtom)
  const setOpen = useSetAtom(globalToastOpenAtom)
  const active = toasts.some((item) => item.open)
  useLayoutEffect(() => {
    setOpen(active)
    return () => setOpen(false)
  }, [active, setOpen])
  if (busy) return null
  const content = (
    <ToastProvider>
      {toasts.map(({ id, title, description, action, ...props }) => (
        <Toast
          key={id}
          {...props}
          variant={isPlaying ? 'default' : props.variant}
          duration={
            props.duration ??
            (isPlaying
              ? action
                ? 6000
                : props.variant === 'destructive'
                  ? 5000
                  : 3000
              : undefined)
          }
          className={cn(
            isPlaying && [toastSurface, 'w-fit max-w-full justify-start space-x-0 pr-3.5'],
            props.className,
          )}
        >
          {isPlaying && props.variant === 'destructive' && (
            <i
              aria-hidden
              className="icon-[mingcute--warning-line] size-[18px] shrink-0 text-[var(--player-fg-muted)]"
            />
          )}
          <div className={cn('grid gap-1', isPlaying && 'min-w-0 wrap-anywhere')}>
            {title && <ToastTitle>{title}</ToastTitle>}
            {description && <ToastDescription>{description}</ToastDescription>}
          </div>
          {action}
          {(!isPlaying || props.duration === Infinity) && <ToastClose />}
        </Toast>
      ))}
      <ToastViewport
        ref={viewport}
        data-player-theme={isPlaying ? '' : undefined}
        className={cn(
          isPlaying && [
            cornerMotion,
            'dark top-auto right-4 bottom-4 w-fit max-w-[min(400px,calc(100%-2rem))] p-0 sm:right-4 sm:bottom-4 md:max-w-[400px]',
          ],
        )}
      />
    </ToastProvider>
  )
  return isPlaying && root ? createPortal(content, root) : content
}
