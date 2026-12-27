import type { ActiveNotice } from '@renderer/features/player/toast/queue'
import { playerNoticeAtom, playerToast, playerToastMountedAtom } from '@renderer/atoms/player-toast'
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion'
import { useAtomValue, useSetAtom } from 'jotai'
import { useEffect, useLayoutEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { MatchNotifications } from './MatchNotifications'

export function PlayerToastHost() {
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
  const { t } = useTranslation('player')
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
      inert={!present}
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduced ? 0 : 0.18, ease: [0.22, 1, 0.36, 1] }}
      exit={{
        opacity: 0,
        y: reduced ? 0 : 4,
        transition: { duration: reduced ? 0 : 0.12, ease: 'easeIn' },
      }}
      data-player-toast={item.key}
      className="no-drag-region player-glass bg-player-popover absolute right-4 bottom-4 z-(--z-toast) flex min-h-11 max-w-[min(360px,calc(100%-2rem))] items-center gap-3 rounded-xl border border-white/15 px-4 py-2 text-sm text-white shadow-lg"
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
      <span
        role={item.kind === 'error' ? 'alert' : 'status'}
        className="min-w-0 leading-5 wrap-anywhere"
      >
        {item.message}
      </span>
      {item.actions?.map((action) => (
        <button
          key={action.label}
          type="button"
          className="shrink-0 rounded px-1 py-1 font-medium hover:bg-white/10"
          onClick={() => {
            dismiss()
            action.run()
          }}
        >
          {action.label}
        </button>
      ))}
      {item.kind !== 'success' && (
        <button
          type="button"
          aria-label={t('matchToast.close')}
          className="-mr-2 grid size-6 shrink-0 place-items-center rounded text-white/60 hover:bg-white/10 hover:text-white"
          onClick={dismiss}
        >
          <i aria-hidden className="icon-[mingcute--close-line] text-base" />
        </button>
      )}
    </m.div>
  )
}
