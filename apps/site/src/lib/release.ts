/**
 * 下载地址与版本。
 *
 * 构建时写入仓库当前版本作为初值，页面打开后再读更新镜像的 channels.json 取最新稳定版，
 * 这样官网不需要随每次发版重新部署；读取失败就沿用构建时的版本。
 * 主按钮优先使用已确认可读的 R2 安装包。其他格式仍由 GitHub Release 提供。
 */
import {
  linuxArtifactNames,
  macArtifactNames,
  mirrorAssetURL,
  RELEASE_REPOSITORY,
  UPDATE_MIRROR_ROOT,
  windowsSetupName,
} from '@marchen-dev/shared/update-policy'

export type DesktopOS = 'mac' | 'windows' | 'linux'

export const BUILD_VERSION: string = __SITE_VERSION__

export const GITHUB_REPO = `https://github.com/${RELEASE_REPOSITORY}`
const GITHUB_RELEASES = `${GITHUB_REPO}/releases`
export const LATEST_RELEASE_URL = `${GITHUB_RELEASES}/latest`
/** 网页版播放器 */
export const PLAYER_URL = 'https://marchen-play.suemor.com/?entry_source=site'

export const OS_NAMES: Record<DesktopOS, string> = {
  mac: 'macOS',
  windows: 'Windows',
  linux: 'Linux',
}

/** 无法判断 Linux 架构时保留发行页选择，避免给 ARM 设备下载 x64 安装包。 */
function installerName(os: DesktopOS, version: string) {
  if (os === 'mac') return macArtifactNames(version).dmg
  if (os === 'windows') return windowsSetupName(version)
  const platform = [navigator.platform, navigator.userAgent].join(' ')
  if (/android/i.test(platform)) return null
  if (/aarch64|arm64/i.test(platform)) return linuxArtifactNames(version, 'arm64').appImage
  if (/x86_64|amd64/i.test(platform)) return linuxArtifactNames(version, 'x64').appImage
  return null
}

export interface DownloadLink {
  href: string
  channel: 'r2' | 'github' | 'release_page'
}

export type DownloadResolution = DownloadLink & {
  reason: 'available' | 'unknown_arch' | 'timeout' | 'network' | 'http_error' | 'empty'
}

export function githubDownload(os: DesktopOS, version: string): DownloadLink {
  const name = installerName(os, version)
  return name
    ? {
        href: `${GITHUB_RELEASES}/download/v${version}/${encodeURIComponent(name)}`,
        channel: 'github',
      }
    : { href: LATEST_RELEASE_URL, channel: 'release_page' }
}

/** 页面加载时只探测当前平台，不等到点击时再异步导航。 */
export async function resolveDownload(
  os: DesktopOS,
  version: string,
  signal: AbortSignal,
): Promise<DownloadResolution> {
  const name = installerName(os, version)
  if (!name) return { href: LATEST_RELEASE_URL, channel: 'release_page', reason: 'unknown_arch' }
  const fallback = githubDownload(os, version)
  const url = mirrorAssetURL(`v${version}`, name)
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
    })
    if (!response.ok) return { ...fallback, reason: 'http_error' }
    if (!(Number(response.headers.get('content-length')) > 0))
      return { ...fallback, reason: 'empty' }
    return { href: url, channel: 'r2', reason: 'available' }
  } catch (error) {
    return {
      ...fallback,
      reason:
        error instanceof DOMException && error.name === 'TimeoutError' ? 'timeout' : 'network',
    }
  }
}

type DeviceInfo = Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> & {
  userAgentData?: { mobile?: boolean; platform?: string }
}

/** 手机、平板都优先使用网页版。Android UA 常含 Linux，QQ 内置浏览器还可能带 InMagicWin。 */
export function detectOS(nav: DeviceInfo = navigator): DesktopOS | 'mobile' {
  const hints = nav.userAgentData
  const platform = `${hints?.platform ?? ''} ${nav.userAgent}`
  // iPadOS 请求桌面网站时可能同时报告 Macintosh 和 MacIntel。
  if (
    hints?.mobile ||
    /Android|iPhone|iPad|iPod|Windows Phone|HarmonyOS|\bMobile\b/i.test(platform) ||
    (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
  )
    return 'mobile'
  if (/\bWindows\b|\bWin(?:32|64)\b/i.test(platform)) return 'windows'
  if (/linux|x11/i.test(platform)) return 'linux'
  return 'mac'
}

const STABLE_VERSION = /^\d+\.\d+\.\d+$/

export async function fetchLatestVersion(signal: AbortSignal): Promise<string | null> {
  try {
    const response = await fetch(`${UPDATE_MIRROR_ROOT}/channels.json`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
    })
    if (!response.ok) return null
    const { stable } = (await response.json()) as { stable?: unknown }
    return typeof stable === 'string' && STABLE_VERSION.test(stable) ? stable : null
  } catch {
    return null
  }
}
