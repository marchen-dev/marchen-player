import { RELEASE_REPOSITORY } from '../../packages/shared/src/update-policy.ts'

/** 渠道发布与镜像同步共用：读 GitHub 发行列表与更新元数据 */
export function createGitHubApi(token) {
  if (!token) throw new Error('需要 GH_TOKEN 读取发布列表')
  if (process.env.GITHUB_REPOSITORY && process.env.GITHUB_REPOSITORY !== RELEASE_REPOSITORY)
    throw new Error('只允许目标仓库更新渠道')
  const apiBase = `https://api.github.com/repos/${RELEASE_REPOSITORY}`
  return async function api(path, method = 'GET', body, allowMissing = false) {
    const response = await fetch(apiBase + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30000),
    })
    if (allowMissing && response.status === 404) return null
    if (!response.ok) throw new Error(`GitHub ${method} ${path}：${response.status}`)
    return response.json()
  }
}

export async function listReleases(api) {
  const releases = []
  for (let page = 1; ; page++) {
    const batch = await api(`/releases?per_page=100&page=${page}`)
    releases.push(...batch)
    if (batch.length < 100) break
  }
  return releases
}

/** 读取更新元数据（latest.yml、appcast 等小文件） */
export async function readMetadataAsset(asset) {
  // 不向下载域名传递 GitHub 凭据；公开发行必须可匿名下载。
  const response = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(30000) })
  if (!response.ok) throw new Error(`元数据下载失败：${asset.name} ${response.status}`)
  if (asset.size > 2 * 1024 * 1024) throw new Error('更新元数据超过大小限制')
  const text = await response.text()
  if (Buffer.byteLength(text) !== asset.size) throw new Error('元数据下载长度不符')
  return text
}
