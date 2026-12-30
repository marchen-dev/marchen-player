import { siteForPlayer } from '@marchen-dev/shared/sample-embed'

// 在设置初始化前固定本页模式，不因路由切换或外部消息改变普通播放器的存储策略。
const url =
  typeof window !== 'undefined' &&
  !window.electron &&
  window.parent !== window.self &&
  window.location?.href
    ? new URL(window.location.href)
    : null
export const sampleHost =
  url?.searchParams.get('embed') === 'sample' ? siteForPlayer(url.origin) : undefined
export const sampleLanguage = url?.searchParams.get('lang') === 'en' ? 'en' : 'zh-CN'
