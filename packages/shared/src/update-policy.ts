/** 桌面端与发行脚本共用；未知格式不默认归入稳定渠道。 */
export type UpdateChannel = 'stable' | 'beta' | 'alpha'
export const UPDATE_CHANNELS: readonly UpdateChannel[] = ['stable', 'beta', 'alpha']
export const RELEASE_REPOSITORY = 'marchen-dev/marchen-player'
export const UPDATE_FEED_ROOT = `https://raw.githubusercontent.com/${RELEASE_REPOSITORY}/update-feeds`
/**
 * Windows / Linux 的更新镜像（Cloudflare R2）。目录结构与 update-feeds 分支、GitHub Release 一一对应：
 * 渠道文件在 `<平台>/<渠道>/`，安装包在 `releases/<tag>/`。官网的稳定版 DMG 也在镜像中，Sparkle 更新仍只用 GitHub。
 */
export const UPDATE_MIRROR_ROOT = 'https://assets.suemor.cc/marchen/updates'
/** 镜像里安装包的地址；路径保留版本号，Windows 差分按版本号替换推算旧 blockmap 时才找得到 */
export function mirrorAssetURL(tag: string, name: string) {
  return `${UPDATE_MIRROR_ROOT}/releases/${tag}/${encodeURIComponent(name)}`
}
export type UpdateSource = 'mirror' | 'github'
const rank: Record<UpdateChannel, number> = { alpha: 0, beta: 1, stable: 2 }

export function parseReleaseVersion(version: string) {
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(alpha|beta)\.(0|[1-9]\d*))?$/.exec(
    version,
  )
  if (!match || match[0] !== version) throw new Error(`不支持的发行版本：${version}`)
  const numbers = [match[1], match[2], match[3], match[5] ?? '0'].map(Number)
  if (!numbers.every(Number.isSafeInteger)) throw new Error('版本数字超出安全范围')
  return {
    version,
    channel: (match[4] ?? 'stable') as UpdateChannel,
    numbers,
  }
}
export function compareReleaseVersions(a: string, b: string): number {
  const left = parseReleaseVersion(a)
  const right = parseReleaseVersion(b)
  const l = [...left.numbers.slice(0, 3), rank[left.channel], left.numbers[3]]
  const r = [...right.numbers.slice(0, 3), rank[right.channel], right.numbers[3]]
  for (let i = 0; i < l.length; i++) {
    if (l[i] !== r[i]) return l[i] > r[i] ? 1 : -1
  }
  return 0
}
export function acceptsChannel(installed: UpdateChannel, candidate: UpdateChannel) {
  return rank[candidate] >= rank[installed]
}
export function canUpdateTo(installed: string, candidate: string): boolean {
  return (
    acceptsChannel(
      parseReleaseVersion(installed).channel,
      parseReleaseVersion(candidate).channel,
    ) && compareReleaseVersions(candidate, installed) > 0
  )
}
export function windowsMetadataName(channel: UpdateChannel) {
  return `${channel === 'stable' ? 'latest' : channel}.yml`
}
/** Linux 只发行这两个架构 */
export type LinuxUpdateArch = 'x64' | 'arm64'
export const LINUX_UPDATE_ARCHES: readonly LinuxUpdateArch[] = ['x64', 'arm64']
/**
 * electron-updater 在 Linux 上读取 `<channel>-linux[-<arch>].yml`，x64 不带架构后缀；
 * 架构由文件名天然隔离，同一渠道目录可以同时存放两个架构的元数据。
 */
export function linuxMetadataName(channel: UpdateChannel, arch: LinuxUpdateArch) {
  return `${channel === 'stable' ? 'latest' : channel}-linux${arch === 'x64' ? '' : `-${arch}`}.yml`
}
/**
 * 安装包命名：platform 为当前命名，文件名带系统名，便于在 Release 页区分 macOS / Windows / Linux；
 * legacy 为 1.0.7 及更早的发行，沿用不带系统名的旧命名。读取历史发行（渠道源、差分基线）时两种都要识别，
 * 校验本次构建产物时只认 platform。必须与 electron-builder.yml 的 artifactName 保持一致。
 */
export type ArtifactNaming = 'platform' | 'legacy'
export const ARTIFACT_NAMINGS: readonly ArtifactNaming[] = ['platform', 'legacy']
export function macArtifactNames(version: string, naming: ArtifactNaming = 'platform') {
  const base = `Marchen-${version}-${naming === 'platform' ? 'macos-' : ''}arm64`
  return { zip: `${base}.zip`, dmg: `${base}.dmg` }
}
/**
 * Linux 架构名沿用发行版习惯，由 electron-builder 按目标格式改写 `${arch}`：AppImage 的 x64 为 x86_64，
 * deb 为 amd64。AppImage 的 blockmap 内嵌在文件中，不单独发布。
 */
export function linuxArtifactNames(
  version: string,
  arch: LinuxUpdateArch,
  naming: ArtifactNaming = 'platform',
) {
  const base = `Marchen-${version}-${naming === 'platform' ? 'linux-' : ''}`
  return {
    appImage: `${base}${arch === 'x64' ? 'x86_64' : arch}.AppImage`,
    deb: `${base}${arch === 'x64' ? 'amd64' : arch}.deb`,
  }
}
export function windowsSetupName(version: string) {
  return `Marchen-${version}-windows-x64-setup.exe`
}
/** 历史发行按 macOS dmg 判断命名：同一发行的所有平台安装包总是使用同一种命名 */
export function releaseArtifactNaming(
  version: string,
  assetNames: Iterable<string>,
): ArtifactNaming {
  const names = new Set(assetNames)
  return names.has(macArtifactNames(version, 'platform').dmg) ? 'platform' : 'legacy'
}
export function updateFeedURL(
  platform: 'mac' | 'windows' | 'linux',
  channel: UpdateChannel,
  source: UpdateSource = 'github',
) {
  if (platform === 'mac') return `${UPDATE_FEED_ROOT}/mac/${channel}.xml`
  const root = source === 'mirror' ? UPDATE_MIRROR_ROOT : UPDATE_FEED_ROOT
  return `${root}/${platform}/${channel}/`
}

/** 显示版本保持 SemVer，Mac 内部构建号使用 Sparkle/系统可比较的 a/b 后缀。 */
export function sparkleBuildVersion(version: string): string {
  const { channel, numbers } = parseReleaseVersion(version)
  const base = numbers.slice(0, 3).join('.')
  if (channel === 'stable') return base
  if (numbers[3] > 254) throw new Error('macOS 预发布序号最多为 254，请推进目标版本')
  return `${base}${channel === 'alpha' ? 'a' : 'b'}${numbers[3] + 1}`
}
export function releaseVersionFromSparkle(build: string): string {
  const match = /^(\d+\.\d+\.\d+)([ab])([1-9]\d*)$/.exec(build)
  const version = match
    ? `${match[1]}-${match[2] === 'a' ? 'alpha' : 'beta'}.${Number(match[3]) - 1}`
    : build
  if (sparkleBuildVersion(version) !== build) throw new Error('无效的 Mac 构建版本')
  return version
}
