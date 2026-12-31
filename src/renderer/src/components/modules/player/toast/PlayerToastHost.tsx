import type { ActiveNotice } from '@renderer/features/player/toast/queue'
import { GlassFilter } from '@marchen-dev/player-ui'
import {
  playerNoticeAtom,
  playerToast,
  playerToastMountedAtom,
  playerToastRootAtom,
} from '@renderer/atoms/player-toast'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime/portal'
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion'
import { useAtomValue, useSetAtom } from 'jotai'
import { X } from 'lucide-react'
import { useEffect, useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { MatchNotifications } from './MatchNotifications'
import { cornerMotion, toastSurface, useNoticePlacement } from './use-notice-placement'

export function PlayerToastHost() {
  const portal = usePlayerPortalContainer()
  const setRoot = useSetAtom(playerToastRootAtom)
  useLayoutEffect(() => {
    setRoot(portal?.parentElement ?? null)
    return () => setRoot(null)
  }, [portal, setRoot])
  const item = useAtomValue(playerNoticeAtom)
  useLayoutEffect(() => () => playerToast.clear(), [])
  return (
    <>
      <MatchNotifications />
      <AnimatePresence mode="wait">
        {item && <PlayerToastItem key={item.id} item={item} />}
      </AnimatePresence>
    </>
  )
}
function PlayerToastItem({ item }: { item: ActiveNotice }) {
  const { t } = useTranslation('common')
  const ref = useNoticePlacement<HTMLDivElement>()
  const present = useIsPresent()
  const reduced = useReducedMotion()
  const setMounted = useSetAtom(playerToastMountedAtom)
  useLayoutEffect(() => {
    setMounted(true)
    return () => setMounted(false)
  }, [setMounted])
  useEffect(() => {
    item.onShown?.()
  }, [item])
  const dismiss = () => playerToast.dismiss(item.id)
  return (
    <m.div
      ref={ref}
      inert={!present}
      initial={reduced ? false : { opacity: 0, y: 6, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
      exit={{
        opacity: 0,
        y: reduced ? 0 : 3,
        transition: { duration: reduced ? 0 : 0.12, ease: 'easeIn' },
      }}
      data-player-toast={item.key}
      className={`${toastSurface} ${!item.title && !item.actions?.length ? 'rounded-[22px]' : 'rounded-2xl'} ${cornerMotion} absolute right-4 bottom-4 z-(--z-toast) max-w-[min(400px,calc(100%-2rem))] pr-2`}
      onPointerEnter={() => playerToast.hold(item.id, 'pointer', true)}
      onPointerLeave={() => playerToast.hold(item.id, 'pointer', false)}
      onFocusCapture={() => playerToast.hold(item.id, 'focus', true)}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) playerToast.hold(item.id, 'focus', false)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          dismiss()
        }
      }}
    >
      <GlassFilter variant="toast" />
      {item.kind === 'success' && (
        <i
          aria-hidden
          className="icon-[mingcute--check-circle-fill] size-[18px] shrink-0 text-white"
        />
      )}
      {item.kind === 'error' && (
        <i aria-hidden className="icon-[mingcute--warning-fill] size-[18px] shrink-0 text-white" />
      )}
      <span role={item.kind === 'error' ? 'alert' : 'status'} className="min-w-0 leading-5">
        {item.title && (
          <span lang={CONTENT_LANG} className="block truncate font-medium">
            {item.title}
          </span>
        )}
        <span className={item.title ? 'block text-xs text-white/70' : 'line-clamp-2 wrap-anywhere'}>
          {item.message}
        </span>
      </span>
      {item.actions?.map((action) => (
        <button
          key={action.label}
          type="button"
          className="shrink-0 rounded-full bg-[var(--player-settings-selected)] px-2.5 py-1 text-[13px] font-medium text-[var(--player-fg)] hover:bg-white/20"
          onClick={() => {
            dismiss()
            action.run()
          }}
        >
          {action.label}
        </button>
      ))}
      <button
        type="button"
        aria-label={t('action.close')}
        className="shrink-0 rounded-full p-1 text-white/75 hover:bg-white/10 hover:text-white focus-visible:ring-2"
        onClick={() => playerToast.closeByButton(item.id)}
      >
        <X aria-hidden className="size-4" />
      </button>
    </m.div>
  )
}
