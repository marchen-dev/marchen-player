import type { SiteLanguage } from '../i18n'
import type { SiteEventMap, SiteSection } from './contracts'
import { nanoid } from 'nanoid'
import { detectOS } from '../lib/release'

type Client = typeof import('posthog-js').default
type Send = (client: Client) => void
let dispatch: (send: Send) => void = () => {}
let enabled = false
let latestDemoId: string | undefined

export function track<K extends keyof SiteEventMap>(name: K, properties: SiteEventMap[K]) {
  dispatch((client) => client.capture(name, properties))
}

export function reportSiteError(error: unknown, operation: string) {
  dispatch((client) => client.captureException(error, { operation }))
}

// 只在当前文档内保留最近一次打开的试玩，不跨页面、标签或用户持久化。
export function openDemo() {
  latestDemoId = nanoid()
  track('site_demo_opened', { demo_id: latestDemoId, attempt: 1, position: 'demo' })
  return latestDemoId
}

export function trackDownload(
  download: Pick<SiteEventMap['site_download_clicked'], 'os' | 'channel' | 'download_version'>,
) {
  track('site_download_clicked', {
    ...download,
    position: 'hero',
    demo_opened: !!latestDemoId,
    demo_id: latestDemoId,
  })
}

export function trackWeb(position: SiteEventMap['site_web_player_clicked']['position']) {
  track('site_web_player_clicked', { position, demo_id: latestDemoId })
}

export function observeSections() {
  if (!enabled || !('IntersectionObserver' in window)) return
  const observer = new IntersectionObserver(
    (entries) => {
      for (const item of entries) {
        if (item.intersectionRatio < 0.25) continue
        observer.unobserve(item.target)
        track('site_section_viewed', {
          section: (item.target as HTMLElement).dataset.section as SiteSection,
        })
      }
    },
    { threshold: 0.25 },
  )
  document.querySelectorAll('[data-section]').forEach((node) => observer.observe(node))
  return () => observer.disconnect()
}

export async function initializeSiteTelemetry(language: SiteLanguage) {
  const key = import.meta.env.VITE_POSTHOG_KEY?.trim()
  const host = import.meta.env.VITE_POSTHOG_HOST?.trim()
  if (!key || !host || (!__SITE_PRODUCTION__ && import.meta.env.VITE_TELEMETRY_DEBUG !== 'true'))
    return
  // SDK 独立分包，水合不等待网络。只暂存初始化期间的动作，加载失败就丢弃。
  enabled = true
  const pending: Send[] = []
  dispatch = (send) => {
    if (pending.length < 100) pending.push(send)
  }
  try {
    track('site_view', {
      referrer_host: document.referrer ? new URL(document.referrer).hostname : '',
    })
    const { default: client } = await import('posthog-js')
    const common = {
      app_target: 'site',
      entry_source: 'direct',
      ui_language: language,
      environment: __SITE_PRODUCTION__ ? 'production' : 'preview',
      site_device: detectOS() === 'mobile' ? 'mobile' : 'desktop',
      platform: navigator.platform || 'web',
      version: __SITE_VERSION__,
    }
    client.init(key, {
      api_host: host,
      ui_host: 'https://us.posthog.com',
      defaults: '2026-08-30',
      persistence: 'localStorage',
      autocapture: true,
      capture_pageview: true,
      capture_pageleave: true,
      capture_exceptions: true,
      capture_performance: { web_vitals: true },
      disable_session_recording: false,
      advanced_disable_feature_flags: true,
      mask_all_text: false,
      mask_all_element_attributes: false,
      session_recording: {
        blockSelector: '[data-telemetry-replay-block]',
        maskAllInputs: false,
        maskTextSelector: null,
      },
      // 自动事件（包括初始化时的 pageview）和业务事件使用相同的来源维度。
      before_send(event) {
        if (event) Object.assign(event.properties, common)
        return event
      },
    })
    dispatch = (send) => {
      try {
        send(client)
      } catch (error) {
        console.warn('[site] 遥测调用失败', error)
      }
    }
    pending.splice(0).forEach(dispatch)
  } catch (error) {
    dispatch = () => {}
    console.warn('[site] 遥测初始化失败', error)
  }
}
