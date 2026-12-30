import type { ReactNode } from 'react'
import { cn } from '@renderer/lib/utils'
import { m, useReducedMotion } from 'framer-motion'
import { cornerMotion, useNoticePlacement } from '../player/toast/use-notice-placement'

export const playerNoticeSurface =
  'no-drag-region bg-player-popover player-glass rounded-2xl border border-white/15 p-5 pr-10 text-white shadow-xl'
export const noticeAction =
  'border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white'

/** 公告与下载推广共用卡片外壳；展示时机和操作仍由各入口管理。 */
export function NoticeCard({
  player = false,
  titleId,
  announcement,
  className,
  children,
}: {
  player?: boolean
  titleId: string
  announcement?: string
  className?: string
  children: ReactNode
}) {
  const ref = useNoticePlacement<HTMLElement>(player)
  const reduced = useReducedMotion()
  return (
    <m.aside
      ref={player ? ref : undefined}
      role="dialog"
      aria-labelledby={titleId}
      data-announcement={announcement}
      className={cn(
        player
          ? [
              playerNoticeSurface,
              cornerMotion,
              'absolute right-4 bottom-4 z-(--z-toast) w-[360px] max-w-[calc(100%-2rem)]',
            ]
          : 'bg-popover text-popover-foreground fixed right-6 bottom-6 rounded-2xl border shadow-lg',
        className,
      )}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: player && reduced ? 0 : 0.2 }}
    >
      {children}
    </m.aside>
  )
}
