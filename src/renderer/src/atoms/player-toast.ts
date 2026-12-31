import type { ActiveNotice } from '@renderer/features/player/toast/queue'
import { PlayerToastQueue } from '@renderer/features/player/toast/queue'
import { atom } from 'jotai'
import { playerEngineStateAtom } from './player-engine'
import { jotaiStore } from './store'

export const playerNoticeAtom = atom<ActiveNotice | null>(null)
export const playerToast = new PlayerToastQueue((item) => jotaiStore.set(playerNoticeAtom, item))
// 退场动画结束前继续占用右下角，避免公告提前出现。
export const playerToastMountedAtom = atom(false)
export const globalToastOpenAtom = atom(false)
export const samplePromoOpenAtom = atom(false)
export const desktopPromoOpenAtom = atom(false)

/** 播放失败只保留中央错误态，其他通知和推广暂时让位。 */
export const playerToastBusyAtom = atom((get) =>
  Boolean(
    get(playerNoticeAtom) || get(playerToastMountedAtom) || get(playerEngineStateAtom)?.error,
  ),
)
export const promoBlockedAtom = atom((get) => get(playerToastBusyAtom) || get(globalToastOpenAtom))
export const bottomRightBusyAtom = atom(
  (get) => get(promoBlockedAtom) || get(samplePromoOpenAtom) || get(desktopPromoOpenAtom),
)

export const playerToastRootAtom = atom<HTMLElement | null>(null)
export const noticeSettingsPanelAtom = atom<HTMLElement | null>(null)
export const noticeControllerRectAtom = atom<DOMRect | null>(null)
