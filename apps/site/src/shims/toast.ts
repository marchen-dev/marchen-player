import type { PlayerNotice } from '../../../../src/renderer/src/features/player/toast/queue'

/** 官网没有播放器通知队列，复制失败由演示区显示；成功由工具栏原地反馈。 */
export interface SiteToastDetail {
  title: string
}

export const SITE_TOAST_EVENT = 'marchen-site:toast'

export const playerToast = {
  push({ message }: PlayerNotice) {
    if (typeof window === 'undefined') return
    window.dispatchEvent(
      new CustomEvent<SiteToastDetail>(SITE_TOAST_EVENT, { detail: { title: message } }),
    )
  },
}
