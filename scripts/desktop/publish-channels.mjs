import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { assertChannelAdvance, buildChannelFeeds } from './channel-feeds.mjs'
import { createGitHubApi, listReleases, readMetadataAsset } from './github-releases.mjs'

const publish = process.argv.includes('--publish')
const destination = resolve('.tmp/channel-feeds')
const api = createGitHubApi(process.env.GH_TOKEN)
const releases = await listReleases(api)
const files = await buildChannelFeeds(releases, readMetadataAsset)
// 先在内存验证全部输出，再写预览。没有 --publish 时绝不修改远端。
for (const [name, text] of Object.entries(files)) {
  await mkdir(dirname(join(destination, name)), { recursive: true })
  await writeFile(join(destination, name), text)
}
if (!publish) {
  console.log(`渠道源预览已生成：${destination}`)
} else {
  const ref = await api('/git/ref/heads/update-feeds', 'GET', undefined, true)
  const parent = ref ? await api(`/git/commits/${ref.object.sha}`) : null
  if (ref) {
    const previousFile = await api(
      `/contents/channels.json?ref=${ref.object.sha}`,
      'GET',
      undefined,
      true,
    )
    if (previousFile) {
      const previous = JSON.parse(Buffer.from(previousFile.content, 'base64').toString())
      const next = JSON.parse(files['channels.json'])
      assertChannelAdvance(previous, next)
    }
  }
  const tree = await api('/git/trees', 'POST', {
    tree: Object.entries(files).map(([path, content]) => ({
      path,
      mode: '100644',
      type: 'blob',
      content,
    })),
  })
  if (parent?.tree.sha === tree.sha) {
    console.log('渠道元数据未改变，无需提交')
  } else {
    const commit = await api('/git/commits', 'POST', {
      message: 'chore(release): synchronize update channels',
      tree: tree.sha,
      parents: ref ? [ref.object.sha] : [],
    })
    if (ref) await api('/git/refs/heads/update-feeds', 'PATCH', { sha: commit.sha, force: false })
    else await api('/git/refs', 'POST', { ref: 'refs/heads/update-feeds', sha: commit.sha })
    console.log('三个渠道已在同一个提交中发布')
  }
}
