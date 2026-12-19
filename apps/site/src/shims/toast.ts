/**
 * 替换播放器的 toast：弹幕渲染器复制成功或失败时会调用它。
 * 官网没有全局提示系统，这里转成一个 DOM 事件，由演示区自己显示一行小提示。
 */
export interface SiteToastDetail {
  title: string
  variant?: 'destructive'
}

export const SITE_TOAST_EVENT = 'marchen-site:toast'

export function toast(options: { title?: unknown; variant?: string; duration?: number }) {
  if (typeof window === 'undefined' || typeof options.title !== 'string') return
  const detail: SiteToastDetail = {
    title: options.title,
    variant: options.variant === 'destructive' ? 'destructive' : undefined,
  }
  window.dispatchEvent(new CustomEvent(SITE_TOAST_EVENT, { detail }))
}
