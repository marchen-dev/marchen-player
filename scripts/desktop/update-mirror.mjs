import { parse, stringify } from 'yaml'
import {
  acceptsChannel,
  macArtifactNames,
  mirrorAssetURL,
  parseReleaseVersion,
  RELEASE_REPOSITORY,
  releaseArtifactNaming,
  UPDATE_CHANNELS,
  UPDATE_MIRROR_ROOT,
} from '../../packages/shared/src/update-policy.ts'
import { eligibleReleases } from './channel-feeds.mjs'

/**
 * Windows / Linux 更新镜像（R2）的计划：由 buildChannelFeeds 的输出生成镜像版渠道文件，
 * 并列出要上传的安装包。只做纯计算，上传在 mirror-channels.mjs。
 *
 * - 渠道文件内容与 GitHub 那份一致，只把下载地址换成镜像地址
 * - 安装包路径保留 `releases/<tag>/<文件名>`：Windows 差分按版本号替换推算旧 blockmap 的地址
 * - 官网额外镜像稳定版 DMG，Sparkle 仍只用 GitHub；deb 由用户去下载页手动下载，也不进镜像
 */

const GITHUB_PREFIX = `https://github.com/${RELEASE_REPOSITORY}/releases/download/`
/** 镜像根地址对应的对象键前缀，例如 `marchen/updates` */
export const MIRROR_KEY_PREFIX = new URL(UPDATE_MIRROR_ROOT).pathname.replace(/^\/|\/$/g, '')
/** 每个渠道往前补传几个 Windows 版本的 blockmap，供差分下载推算旧版本 */
export const BLOCKMAP_HISTORY = 3

/** GitHub Release 下载地址 → { tag, name } */
const parseGitHubAsset = (url) => {
  if (!url.startsWith(GITHUB_PREFIX))
    throw new Error(`渠道文件引用了 GitHub Release 以外的地址：${url}`)
  const [tag, name, ...rest] = url.slice(GITHUB_PREFIX.length).split('/')
  if (!tag || !name || rest.length > 0) throw new Error(`无法解析安装包地址：${url}`)
  return { tag, name: decodeURIComponent(name) }
}

/** 镜像地址 → R2 对象键 */
export const mirrorObjectKey = (url) => decodeURIComponent(new URL(url).pathname.replace(/^\//, ''))

const isWindowsInstaller = (name) => name.endsWith('-setup.exe')

/**
 * @param {Record<string, string>} files buildChannelFeeds 的输出
 * @param {Array} releases GitHub 发行列表（用于查安装包大小与补传旧 blockmap）
 * @returns {{ feeds: Record<string, string>, assets: Array<{ key: string, source: string, size: number, sha512?: string, sha256?: string }> }} 镜像渠道与上传清单
 */
export function planMirror(files, releases, { blockmapHistory = BLOCKMAP_HISTORY } = {}) {
  const releaseAssets = new Map(
    releases.map((release) => [
      release.tag_name,
      new Map(release.assets.map((asset) => [asset.name, asset])),
    ]),
  )
  const assets = new Map()
  const addAsset = (tag, name, sha512, sha256) => {
    const asset = releaseAssets.get(tag)?.get(name)
    if (!asset || asset.state !== 'uploaded' || asset.size <= 0)
      throw new Error(`镜像需要的发行资产不存在：${tag}/${name}`)
    const key = mirrorObjectKey(mirrorAssetURL(tag, name))
    const previous = assets.get(key)
    assets.set(key, {
      key,
      source: asset.browser_download_url,
      size: asset.size,
      sha512: sha512 ?? previous?.sha512,
      sha256,
    })
  }
  const rewrite = (url, sha512) => {
    const { tag, name } = parseGitHubAsset(url)
    // deb 不在应用内安装（只检查版本、引导去下载页），保留 GitHub 地址，不占镜像空间
    if (name.endsWith('.deb')) return url
    addAsset(tag, name, sha512)
    if (isWindowsInstaller(name)) addAsset(tag, `${name}.blockmap`)
    return mirrorAssetURL(tag, name)
  }

  const feeds = {}
  for (const [path, text] of Object.entries(files)) {
    if (!path.startsWith('windows/') && !path.startsWith('linux/')) continue
    const metadata = parse(text)
    metadata.files = metadata.files.map((file) => ({
      ...file,
      url: rewrite(file.url, file.sha512),
    }))
    if (metadata.path) metadata.path = rewrite(metadata.path, metadata.sha512)
    feeds[path] = stringify(metadata)
  }
  // 渠道版本索引最后上传，也用于下次同步时防止渠道回退
  feeds['channels.json'] = files['channels.json']

  const index = JSON.parse(files['channels.json'])
  // DMG 不属于 Sparkle 更新源，仅提供给官网主下载按钮。
  if (index.stable) {
    const tag = `v${index.stable}`
    const entries = releaseAssets.get(tag)
    const naming = releaseArtifactNaming(index.stable, entries?.keys() ?? [])
    const { dmg } = macArtifactNames(index.stable, naming)
    const digest = entries?.get(dmg)?.digest
    if (digest) {
      if (!/^sha256:[a-f0-9]{64}$/.test(digest)) throw new Error(`DMG 摘要格式错误：${dmg}`)
    }
    addAsset(tag, dmg, undefined, digest?.slice(7))
  }
  // 补传旧版本的 Windows blockmap：差分下载会把新版本地址里的版本号换成当前安装的版本，去取旧 blockmap
  const sorted = eligibleReleases(releases)
  for (const channel of UPDATE_CHANNELS) {
    const current = index[channel]
    if (!current) continue
    const position = sorted.findIndex((release) => release.tag_name === `v${current}`)
    const older = sorted
      .slice(position + 1)
      .filter((release) =>
        acceptsChannel(channel, parseReleaseVersion(release.tag_name.slice(1)).channel),
      )
    for (const release of older.slice(0, blockmapHistory)) {
      const blockmap = release.assets.find((asset) => asset.name.endsWith('-setup.exe.blockmap'))
      if (blockmap) addAsset(release.tag_name, blockmap.name)
    }
  }

  return { feeds, assets: [...assets.values()] }
}

/** 渠道文件改写为镜像版后，与 GitHub 版本除下载地址外必须完全一致 */
export function assertSameMetadata(githubText, mirrorText) {
  const strip = (text) => {
    const metadata = parse(text)
    metadata.files = metadata.files.map(({ url: _url, ...rest }) => rest)
    delete metadata.path
    return JSON.stringify(metadata)
  }
  if (strip(githubText) !== strip(mirrorText)) throw new Error('镜像渠道文件与 GitHub 不一致')
}
