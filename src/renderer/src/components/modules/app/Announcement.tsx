import type { LocalizedAnnouncement } from '@renderer/services/announcement/policy'
import type { AnnouncementTarget } from '@renderer/services/announcement/schema'
import { toLanguageTag } from '@marchen-dev/i18n'
import { bottomRightBusyAtom } from '@renderer/atoms/player-toast'
import { jotaiStore } from '@renderer/atoms/store'
import { useOpenAppSettings } from '@renderer/components/modules/settings/hooks'
import { Button } from '@renderer/components/ui/button'
import { useLanguage } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import {
  announcementAtom,
  closeAnnouncement,
  playerAnnouncementHostAtom,
  reportAnnouncementShown,
  startAnnouncements,
} from '@renderer/services/announcement/controller'
import { localizeAnnouncement } from '@renderer/services/announcement/policy'
import { ANNOUNCEMENT_ICONS } from '@renderer/services/announcement/schema'
import { telemetry } from '@renderer/services/telemetry'
import { AnimatePresence, m } from 'framer-motion'
import { useAtomValue } from 'jotai'
import { useEffect, useId } from 'react'
import { useTranslation } from 'react-i18next'

type Surface = 'player' | 'app'

/** 在应用最外层挂载一次：启动调度，并在播放器之外的页面显示通知 */
export const AnnouncementRoot = () => {
  useEffect(() => startAnnouncements(), [])
  return <AnnouncementHost surface="app" />
}

/**
 * 播放器里的通知位：挂在播放器容器内，Web 全屏时也能看到，外观与其他播放器提示一致。
 * 挂载期间其他页面的通知位让出，同一条通知不会出现两次。
 */
export const PlayerAnnouncementHost = () => {
  useEffect(() => {
    jotaiStore.set(playerAnnouncementHostAtom, (count) => count + 1)
    return () => jotaiStore.set(playerAnnouncementHostAtom, (count) => count - 1)
  }, [])
  return <AnnouncementHost surface="player" />
}

const AnnouncementHost = ({ surface }: { surface: Surface }) => {
  const notice = useAtomValue(announcementAtom)
  const playerHosts = useAtomValue(playerAnnouncementHostAtom)
  // 更高优先级的提示出现时先让位隐藏，收起后再回来
  const busy = useAtomValue(bottomRightBusyAtom)
  const language = toLanguageTag(useLanguage())

  const owner = surface === 'player' || playerHosts === 0
  const localized = notice && owner ? localizeAnnouncement(notice, language) : null
  const visible = Boolean(localized) && !busy

  useEffect(() => {
    if (visible && notice) reportAnnouncementShown(notice, surface)
  }, [visible, notice, surface])

  if (busy) return null
  return (
    <AnimatePresence>
      {visible && localized && notice && (
        <AnnouncementCard
          key={localized.id}
          notice={localized}
          surface={surface}
          onClose={() => closeAnnouncement(notice)}
        />
      )}
    </AnimatePresence>
  )
}

const AnnouncementCard = ({
  notice,
  surface,
  onClose,
}: {
  notice: LocalizedAnnouncement
  surface: Surface
  onClose: () => void
}) => {
  const { t } = useTranslation('common')
  const openSettings = useOpenAppSettings()
  const titleId = useId()
  const player = surface === 'player'

  const open = (target: AnnouncementTarget, element: 'action' | 'hint') => {
    telemetry.capture('announcement_clicked', {
      announcement_id: notice.id,
      element,
      target_type: target.type,
    })
    // Electron 里新窗口请求由主进程转交系统浏览器打开
    if (target.type === 'url') window.open(target.url, '_blank', 'noopener,noreferrer')
    else openSettings(target.tab)
    onClose()
  }

  const dismiss = () => {
    telemetry.capture('announcement_dismissed', { announcement_id: notice.id })
    onClose()
  }

  return (
    <m.aside
      role="dialog"
      aria-labelledby={titleId}
      data-announcement={notice.id}
      className={cn(
        'z-(--z-toast) w-[360px] max-w-[calc(100%-2rem)] rounded-2xl border p-4 pr-9',
        player
          ? 'no-drag-region bg-player-popover player-glass absolute right-4 bottom-4 border-white/15 text-white shadow-xl'
          : 'bg-popover text-popover-foreground fixed right-6 bottom-6 shadow-lg',
      )}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.2 }}
    >
      <button
        type="button"
        aria-label={t('action.close')}
        className={cn(
          'absolute top-3 right-3 rounded-md p-1 transition-colors',
          player ? 'text-white/60 hover:text-white' : 'text-muted-foreground hover:text-foreground',
        )}
        onClick={dismiss}
      >
        <i className="icon-[mingcute--close-line] block text-base" aria-hidden="true" />
      </button>

      <div className="flex gap-2.5">
        {notice.icon && (
          // 图标不加底色，和标题同一行对齐，只做辅助识别
          <i
            className={cn(
              ANNOUNCEMENT_ICONS[notice.icon],
              'mt-px shrink-0 text-lg',
              player ? 'text-white/80' : 'text-foreground/80',
            )}
            aria-hidden="true"
          />
        )}
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-sm font-medium">
            {notice.title}
          </h2>
          {notice.body && (
            <p
              className={cn(
                'mt-1 line-clamp-3 text-[13px] leading-5',
                player ? 'text-white/70' : 'text-muted-foreground',
              )}
            >
              {notice.body}
            </p>
          )}
          {notice.hint && <Hint notice={notice} player={player} onOpen={open} />}
        </div>
      </div>

      {notice.action && (
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            variant={player ? 'outline' : 'default'}
            className={cn(
              'min-w-20',
              player &&
                'border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white',
            )}
            onClick={() => notice.action && open(notice.action.target, 'action')}
          >
            {notice.action.label}
          </Button>
        </div>
      )}
    </m.aside>
  )
}

const Hint = ({
  notice,
  player,
  onOpen,
}: {
  notice: LocalizedAnnouncement
  player: boolean
  onOpen: (target: AnnouncementTarget, element: 'hint') => void
}) => {
  const className = cn(
    'mt-1.5 block text-left text-xs',
    player ? 'text-white/50' : 'text-muted-foreground/80',
  )
  const target = notice.hintAction
  if (!target) return <p className={className}>{notice.hint}</p>
  return (
    <button
      type="button"
      className={cn(className, 'underline-offset-2 hover:underline')}
      onClick={() => onOpen(target, 'hint')}
    >
      {notice.hint}
    </button>
  )
}
