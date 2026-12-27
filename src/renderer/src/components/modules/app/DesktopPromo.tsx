import { desktopPromoOpenAtom, promoBlockedAtom } from '@renderer/atoms/player-toast'
import { jotaiStore } from '@renderer/atoms/store'
import { Button } from '@renderer/components/ui/button'
import { DESKTOP_DOWNLOAD_URL } from '@renderer/constants'
import { getStorageNS } from '@renderer/lib/ns'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { AnimatePresence, m } from 'framer-motion'
import { useAtomValue } from 'jotai'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

const SEEN_KEY = getStorageNS('desktop-promo-seen')
/** 进入页面后稍等再出现，不和首屏加载、拖入视频抢注意力 */
const SHOW_DELAY_MS = 3000

/**
 * 只列网页端做不到的能力，帮用户判断要不要装客户端。
 * 文字在渲染时按 id 取 `desktopPromo.advantages.<id>`，不放在这个模块顶层的常量里。
 */
const ADVANTAGES = [
  { id: 'library', icon: 'icon-[mingcute--movie-line]' },
  { id: 'mediaSources', icon: 'icon-[mingcute--server-line]' },
  { id: 'remote', icon: 'icon-[mingcute--link-line]' },
] as const

const hasSeen = () => {
  try {
    return localStorage.getItem(SEEN_KEY) === '1'
  } catch {
    // 存储不可用时不打扰用户
    return true
  }
}

const markSeen = () => {
  try {
    localStorage.setItem(SEEN_KEY, '1')
  } catch {
    /* 存储不可用时本次关闭即可 */
  }
}

/**
 * 网页端首次访问时在右下角推荐桌面客户端，只出现一次。
 *
 * 右下角与播放控制栏重叠，所以只在播放器空闲时出现；展示中开始播放会暂时收起，
 * 退出播放回到空闲后再显示，不算看过。点「下载」或「以后再说」后不再出现。
 */
export const DesktopPromo = () => {
  const idle = usePlayerLoadingSelector((state) => state.step === 'idle')
  const blocked = useAtomValue(promoBlockedAtom)
  const [open, setOpen] = useState(false)
  const { t } = useTranslation(['app', 'common'])

  useEffect(() => {
    if (blocked || open || !idle || hasSeen()) return
    const timer = window.setTimeout(() => {
      setOpen(true)
      captureFeatureUsed('desktop_promo', 'shown')
    }, SHOW_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [idle, open, blocked])

  // 对外公布卡片是否在显示：远程通知与它共用右下角，先让位
  const visible = open && idle && !blocked
  useEffect(() => {
    jotaiStore.set(desktopPromoOpenAtom, visible)
  }, [visible])
  useEffect(() => () => jotaiStore.set(desktopPromoOpenAtom, false), [])

  const close = (action: 'download' | 'dismiss') => {
    markSeen()
    setOpen(false)
    captureFeatureUsed('desktop_promo', action)
  }

  if (blocked) return null
  return (
    <AnimatePresence>
      {open && idle && (
        <m.aside
          role="dialog"
          aria-labelledby="desktop-promo-title"
          className="bg-popover text-popover-foreground fixed right-6 bottom-6 z-50 w-96 rounded-2xl border p-5 shadow-lg"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ duration: 0.2 }}
        >
          <button
            type="button"
            aria-label={t('common:action.close')}
            className="text-muted-foreground hover:text-foreground absolute top-3 right-3 rounded-md p-1 transition-colors"
            onClick={() => close('dismiss')}
          >
            <i className="icon-[mingcute--close-line] block text-base" aria-hidden="true" />
          </button>
          <h2 id="desktop-promo-title" className="pr-6 font-medium">
            {t('desktopPromo.title')}
          </h2>
          <p className="text-muted-foreground mt-1 text-xs">{t('desktopPromo.subtitle')}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {ADVANTAGES.map((item) => (
              <li key={item.id} className="flex gap-2">
                <i
                  className={`${item.icon} text-muted-foreground mt-0.5 shrink-0 text-base`}
                  aria-hidden="true"
                />
                <span>{t(`desktopPromo.advantages.${item.id}`)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-4 flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => close('dismiss')}>
              {t('desktopPromo.later')}
            </Button>
            <Button size="sm" asChild>
              <a
                href={DESKTOP_DOWNLOAD_URL}
                target="_blank"
                rel="noreferrer"
                onClick={() => close('download')}
              >
                <i className="icon-[mingcute--download-2-line] mr-1 text-base" aria-hidden="true" />
                {t('desktopPromo.download')}
              </a>
            </Button>
          </div>
        </m.aside>
      )}
    </AnimatePresence>
  )
}
