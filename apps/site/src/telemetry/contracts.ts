import type { SiteLanguage } from '../i18n'
import type { DesktopOS, DownloadResolution } from '../lib/release'

export type SiteSection = 'hero' | 'demo' | 'library' | 'formats' | 'web' | 'community'
export type DemoClose = 'button' | 'escape' | 'backdrop' | 'player'
interface Download {
  os: DesktopOS
  download_version: string
  channel: DownloadResolution['channel']
}
interface Attempt {
  demo_id: string
  attempt: number
}
type TimedAttempt = Attempt & { duration_ms: number }

export interface SiteEventMap {
  site_view: { referrer_host: string }
  site_download_clicked: Download & { position: 'hero'; demo_id?: string; demo_opened: boolean }
  site_download_resolved: Download & {
    duration_ms: number
    version_source: 'mirror' | 'build'
    reason: DownloadResolution['reason']
  }
  site_web_player_clicked: { position: 'hero' | 'web' | 'footer' | 'demo'; demo_id?: string }
  site_section_viewed: { section: SiteSection }
  site_demo_opened: Attempt & { position: 'demo' }
  site_demo_retried: Attempt
  site_demo_ready: TimedAttempt
  site_demo_failed: TimedAttempt & { reason: 'timeout' | 'unavailable' }
  site_demo_closed: TimedAttempt & { reason: DemoClose }
  site_feature_switched: { feature: 'library' | 'media_sources' | 'downloads' }
  site_github_clicked: {
    position: 'header' | 'hero' | 'community' | 'footer'
    target: 'repository' | 'release' | 'issues'
  }
  site_community_clicked: { position: 'community' }
  site_language_changed: { from: SiteLanguage; to: SiteLanguage }
}
