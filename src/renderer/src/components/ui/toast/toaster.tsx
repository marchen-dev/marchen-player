'use client'

import { GlassFilter } from '@marchen-dev/player-ui'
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
import { playerToastPolicy } from '@renderer/features/player/toast/queue'
import { cn } from '@renderer/lib/utils'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { useAtomValue, useSetAtom } from 'jotai'
import { useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'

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
  const { t } = useTranslation('common')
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
    // 单条展示时，上一条在悬停期间关闭可能让 Radix 的暂停状态残留。
    <ToastProvider key={toasts[0]?.id}>
      {toasts.map(({ id, title, description, action, playerKind, ...props }) => (
        <Toast
          key={id}
          {...props}
          variant={isPlaying ? 'default' : props.variant}
          duration={
            isPlaying && props.duration !== Infinity
              ? playerToastPolicy[
                  action
                    ? 'action'
                    : (playerKind ?? (props.variant === 'destructive' ? 'error' : 'info'))
                ].duration
              : props.duration
          }
          className={cn(
            isPlaying && [
              toastSurface,
              !action && !(title && description) ? 'rounded-[22px]' : 'rounded-2xl',
              'w-fit max-w-full justify-start space-x-0 pr-2',
            ],
            props.className,
          )}
        >
          {isPlaying && <GlassFilter variant="toast" />}
          {isPlaying && props.variant === 'destructive' && (
            <i
              aria-hidden
              className="icon-[mingcute--warning-fill] size-[18px] shrink-0 text-white"
            />
          )}
          <div className={cn('grid gap-1', isPlaying && 'min-w-0 wrap-anywhere')}>
            {title && <ToastTitle>{title}</ToastTitle>}
            {description && <ToastDescription>{description}</ToastDescription>}
          </div>
          {action}
          <ToastClose
            aria-label={t('action.close')}
            className={cn(
              isPlaying && 'static shrink-0 text-white/70 opacity-100 hover:text-white',
            )}
          />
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
