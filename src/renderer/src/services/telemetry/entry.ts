import { siteForPlayer } from '@marchen-dev/shared/sample-embed'

export interface PlayerEntry {
  entry_source: 'direct' | 'site' | 'site_embed'
  demo_id?: string
  attempt?: number
}

// 页面级归因只用于统计，不参与消息授权，也不写入 install_id 或 SDK 持久化属性。
export function resolvePlayerEntry(url: URL | null, framed: boolean): PlayerEntry {
  if (!url) return { entry_source: 'direct' }
  const params = url.searchParams
  if (!framed) return { entry_source: params.get('entry_source') === 'site' ? 'site' : 'direct' }
  if (!siteForPlayer(url.origin) || params.get('embed') !== 'sample')
    return { entry_source: 'direct' }
  const demoId = params.get('demo_id')
  const attempt = params.get('attempt')
  if (!demoId || !/^[\w-]{21}$/.test(demoId)) return { entry_source: 'site_embed' }
  return {
    entry_source: 'site_embed',
    demo_id: demoId,
    attempt: attempt && /^[1-9]\d{0,5}$/.test(attempt) ? Number(attempt) : undefined,
  }
}

export const playerEntry = resolvePlayerEntry(
  typeof window !== 'undefined' && !window.electron && window.location?.href
    ? new URL(window.location.href)
    : null,
  typeof window !== 'undefined' && window.parent !== window.self,
)
