'use client'

import { globalToastOpenAtom, playerToastBusyAtom } from '@renderer/atoms/player-toast'
import { cn } from '@renderer/lib/utils'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { useAtomValue, useSetAtom } from 'jotai'
import { useLayoutEffect } from 'react'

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
  const busy = useAtomValue(playerToastBusyAtom)
  const setOpen = useSetAtom(globalToastOpenAtom)
  const active = toasts.some((item) => item.open)
  useLayoutEffect(() => {
    setOpen(active)
    return () => setOpen(false)
  }, [active, setOpen])
  if (busy) return null
  return (
    <ToastProvider>
      {toasts.map(({ id, title, description, action, ...props }) => (
        <Toast
          key={id}
          {...props}
          className={cn(
            // 播放时普通提示接入播放器毛玻璃材质；错误提示保留醒目的红色
            isPlaying &&
              props.variant !== 'destructive' &&
              'bg-player-popover player-glass border-white/15 text-white',
            props.className,
          )}
        >
          <div className="grid gap-1">
            {title && <ToastTitle>{title}</ToastTitle>}
            {description && <ToastDescription>{description}</ToastDescription>}
          </div>
          {action}
          <ToastClose />
        </Toast>
      ))}
      {/*
        播放时 toast 浮在视频上：上移避免遮住进度条，并接入播放器的固定深色色板，
        不跟随应用主题（浅色主题下白色的提示块压在画面上很突兀）。
        全局 Toaster 挂在应用根部、不在播放器容器内，所以用属性显式接入。
      */}
      <ToastViewport
        data-player-theme={isPlaying ? '' : undefined}
        className={cn(isPlaying && 'dark sm:bottom-14')}
      />
    </ToastProvider>
  )
}
