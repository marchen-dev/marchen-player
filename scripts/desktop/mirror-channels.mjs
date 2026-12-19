import { createHash } from 'node:crypto'
import { AwsClient } from 'aws4fetch'
import { assertChannelAdvance, buildChannelFeeds } from './channel-feeds.mjs'
import { createGitHubApi, listReleases, readMetadataAsset } from './github-releases.mjs'
import { assertSameMetadata, MIRROR_KEY_PREFIX, planMirror } from './update-mirror.mjs'

/**
 * 把 Windows / Linux 更新和官网稳定版 DMG 同步到 R2 镜像（assets.suemor.cc/marchen/updates）。
 *
 * 顺序：先上传安装包与 blockmap 并逐个校验，全部完成后才上传渠道文件，最后是 channels.json。
 * 中途失败时镜像仍是上一个完整版本，修好后重跑即可；GitHub 的渠道源不受影响。
 * 没有 --publish 时只打印计划，不写 R2。
 */
const publish = process.argv.includes('--publish')
const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET } = process.env
if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET) {
  // 未配置时跳过：镜像是加速手段，客户端连不上会回退 GitHub，不能因此阻断渠道发布
  console.log('::warning::未配置 R2 变量，跳过更新镜像同步')
  process.exit(0)
}

const r2 = new AwsClient({
  accessKeyId: R2_ACCESS_KEY_ID,
  secretAccessKey: R2_SECRET_ACCESS_KEY,
  service: 's3',
  region: 'auto',
})
const endpoint = `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${R2_BUCKET}/`
const objectURL = (key) => endpoint + key.split('/').map(encodeURIComponent).join('/')

async function head(key) {
  const response = await r2.fetch(objectURL(key), { method: 'HEAD' })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`R2 HEAD ${key}：${response.status}`)
  return Number(response.headers.get('content-length'))
}

async function put(key, body, contentType, cacheControl) {
  const response = await r2.fetch(objectURL(key), {
    method: 'PUT',
    body,
    headers: { 'Content-Type': contentType, 'Cache-Control': cacheControl },
  })
  if (!response.ok) throw new Error(`R2 PUT ${key}：${response.status} ${await response.text()}`)
}

const api = createGitHubApi(process.env.GH_TOKEN)
const releases = await listReleases(api)
const files = await buildChannelFeeds(releases, readMetadataAsset)
const plan = planMirror(files, releases)
for (const [path, text] of Object.entries(plan.feeds))
  if (path !== 'channels.json') assertSameMetadata(files[path], text)

console.log(
  `镜像计划：${plan.assets.length} 个安装包文件，${Object.keys(plan.feeds).length} 个渠道文件`,
)
for (const asset of plan.assets) console.log(`  ${asset.key}（${asset.size} 字节）`)
if (!publish) process.exit(0)

// 已有渠道只允许前进或保持，与 GitHub 渠道源同一规则
const indexKey = `${MIRROR_KEY_PREFIX}/channels.json`
const previous = await r2.fetch(objectURL(indexKey))
if (previous.ok)
  assertChannelAdvance(await previous.json(), JSON.parse(plan.feeds['channels.json']))
else if (previous.status !== 404) throw new Error(`R2 读取 channels.json：${previous.status}`)

for (const asset of plan.assets) {
  if ((await head(asset.key)) === asset.size) {
    console.log(`已存在，跳过：${asset.key}`)
    continue
  }
  const response = await fetch(asset.source, { signal: AbortSignal.timeout(10 * 60 * 1000) })
  if (!response.ok) throw new Error(`下载发行资产失败：${asset.source} ${response.status}`)
  const body = Buffer.from(await response.arrayBuffer())
  if (body.length !== asset.size) throw new Error(`发行资产长度不符：${asset.key}`)
  if (asset.sha512 && createHash('sha512').update(body).digest('base64') !== asset.sha512)
    throw new Error(`发行资产校验值不符：${asset.key}`)
  if (asset.sha256 && createHash('sha256').update(body).digest('hex') !== asset.sha256)
    throw new Error(`DMG 校验值不符：${asset.key}`)
  // 带版本号的路径不可变，缓存一年
  await put(asset.key, body, 'application/octet-stream', 'public, max-age=31536000, immutable')
  if ((await head(asset.key)) !== asset.size) throw new Error(`上传后长度不符：${asset.key}`)
  console.log(`已上传：${asset.key}`)
}

// 安装包全部就位后才更新渠道文件；渠道文件不缓存，发版后客户端立即可见
const feedEntries = Object.entries(plan.feeds).sort(([a], [b]) =>
  a === 'channels.json' ? 1 : b === 'channels.json' ? -1 : 0,
)
for (const [path, text] of feedEntries) {
  const key = `${MIRROR_KEY_PREFIX}/${path}`
  const type = path.endsWith('.json') ? 'application/json' : 'text/yaml; charset=utf-8'
  await put(key, text, type, 'no-cache')
  console.log(`已更新渠道文件：${key}`)
}
console.log('更新镜像同步完成')
