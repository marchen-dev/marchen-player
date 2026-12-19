import { expect, it } from 'vitest'
import { parse, stringify } from 'yaml'
import { assertSameMetadata, planMirror } from './update-mirror.mjs'

const GH = 'https://github.com/marchen-dev/marchen-player/releases/download'
const MIRROR = 'https://assets.suemor.cc/marchen/updates/releases'
const sha = Buffer.alloc(64, 1).toString('base64')

const release = (version, names) => ({
  tag_name: `v${version}`,
  draft: false,
  prerelease: version.includes('-'),
  assets: names.map((name) => ({
    name,
    state: 'uploaded',
    size: 100,
    browser_download_url: `${GH}/v${version}/${encodeURIComponent(name)}`,
  })),
})
const windowsFiles = (version) => [
  `Marchen-${version}-windows-x64-setup.exe`,
  `Marchen-${version}-windows-x64-setup.exe.blockmap`,
]
const releases = [
  release('1.1.13', [
    ...windowsFiles('1.1.13'),
    'Marchen-1.1.13-macos-arm64.dmg',
    'Marchen-1.1.13-linux-x86_64.AppImage',
    'Marchen-1.1.13-linux-amd64.deb',
  ]),
  ...['1.1.12', '1.1.11', '1.1.10', '1.1.9'].map((v) => release(v, windowsFiles(v))),
]
const exe = `${GH}/v1.1.13/Marchen-1.1.13-windows-x64-setup.exe`
const files = {
  'mac/stable.xml': '<rss/>',
  'windows/stable/latest.yml': stringify({
    version: '1.1.13',
    files: [{ url: exe, sha512: sha, size: 100 }],
    path: exe,
    sha512: sha,
  }),
  'linux/stable/latest-linux.yml': stringify({
    version: '1.1.13',
    files: [
      { url: `${GH}/v1.1.13/Marchen-1.1.13-linux-x86_64.AppImage`, sha512: sha, size: 100 },
      { url: `${GH}/v1.1.13/Marchen-1.1.13-linux-amd64.deb`, sha512: sha, size: 100 },
    ],
  }),
  'channels.json': JSON.stringify({ stable: '1.1.13', beta: '1.1.13', alpha: '1.1.13' }),
}

it('镜像渠道文件只把下载地址换成镜像，不改写 Sparkle 渠道', () => {
  const { feeds } = planMirror(files, releases)
  expect(Object.keys(feeds).sort()).toEqual([
    'channels.json',
    'linux/stable/latest-linux.yml',
    'windows/stable/latest.yml',
  ])
  const windows = parse(feeds['windows/stable/latest.yml'])
  expect(windows.files[0].url).toBe(`${MIRROR}/v1.1.13/Marchen-1.1.13-windows-x64-setup.exe`)
  expect(windows.path).toBe(windows.files[0].url)
  assertSameMetadata(files['windows/stable/latest.yml'], feeds['windows/stable/latest.yml'])
  // deb 保留 GitHub 地址：不在应用内安装，不占镜像空间
  const linux = parse(feeds['linux/stable/latest-linux.yml'])
  expect(linux.files[0].url).toBe(`${MIRROR}/v1.1.13/Marchen-1.1.13-linux-x86_64.AppImage`)
  expect(linux.files[1].url).toBe(`${GH}/v1.1.13/Marchen-1.1.13-linux-amd64.deb`)
})

it('上传安装包、本版 blockmap 与最近 3 个旧版本的 blockmap，不传 deb', () => {
  const { assets } = planMirror(files, releases)
  expect(assets.map((asset) => asset.key).sort()).toEqual(
    [
      'marchen/updates/releases/v1.1.13/Marchen-1.1.13-macos-arm64.dmg',
      'marchen/updates/releases/v1.1.13/Marchen-1.1.13-windows-x64-setup.exe',
      'marchen/updates/releases/v1.1.13/Marchen-1.1.13-windows-x64-setup.exe.blockmap',
      'marchen/updates/releases/v1.1.13/Marchen-1.1.13-linux-x86_64.AppImage',
      'marchen/updates/releases/v1.1.12/Marchen-1.1.12-windows-x64-setup.exe.blockmap',
      'marchen/updates/releases/v1.1.11/Marchen-1.1.11-windows-x64-setup.exe.blockmap',
      'marchen/updates/releases/v1.1.10/Marchen-1.1.10-windows-x64-setup.exe.blockmap',
    ].sort(),
  )
  const installer = assets.find((asset) => asset.key.endsWith('setup.exe'))
  expect(installer).toMatchObject({ size: 100, sha512: sha, source: exe })
})

it('渠道文件引用了 GitHub Release 以外的地址或不存在的资产时拒绝', () => {
  const foreign = {
    ...files,
    'windows/stable/latest.yml': stringify({
      version: '1.1.13',
      files: [{ url: 'https://example.com/a.exe', sha512: sha }],
    }),
  }
  expect(() => planMirror(foreign, releases)).toThrow('GitHub Release 以外')
  const missing = {
    ...files,
    'windows/stable/latest.yml': stringify({
      version: '1.1.13',
      files: [{ url: `${GH}/v1.1.13/Missing.exe`, sha512: sha }],
    }),
  }
  expect(() => planMirror(missing, releases)).toThrow('不存在')
})

it('镜像与 GitHub 的元数据除地址外不一致时拒绝', () => {
  const changed = stringify({ ...parse(files['windows/stable/latest.yml']), version: '1.1.12' })
  expect(() => assertSameMetadata(files['windows/stable/latest.yml'], changed)).toThrow()
})

it('官网只镜像稳定版 DMG，保留 GitHub 提供的摘要', () => {
  const list = structuredClone(releases)
  const dmg = list[0].assets.find((asset) => asset.name.endsWith('.dmg'))
  dmg.digest = `sha256:${'ab'.repeat(32)}`
  const { assets } = planMirror(files, list)
  expect(assets.filter((a) => a.key.endsWith('.dmg'))).toMatchObject([
    { source: dmg.browser_download_url, sha256: 'ab'.repeat(32) },
  ])
  dmg.digest = 'sha256:bad'
  expect(() => planMirror(files, list)).toThrow('摘要格式错误')
})
