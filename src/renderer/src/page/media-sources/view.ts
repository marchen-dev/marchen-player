import type { BrowseNode } from '@marchen-dev/shared/media-sources'

export type BrowseView = 'grid' | 'list'

/**
 * 子节点主要是带海报的容器（媒体库、剧集、季）或电影时用海报网格，
 * 主要是视频、普通文件夹时用列表。只看当前层级，不读取服务器类型。
 */
export function pickBrowseView(nodes: readonly BrowseNode[]): BrowseView {
  if (nodes.length === 0) return 'list'
  const visual = nodes.filter(
    (node) =>
      node.type === 'collection' ||
      node.type === 'series' ||
      node.type === 'season' ||
      (node.type === 'video' && node.poster),
  ).length
  return visual * 2 > nodes.length ? 'grid' : 'list'
}

/** 秒 → 「24:10」或「1:52:03」 */
export function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (value: number) => String(value).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function formatSize(bytes: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 100 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}

export type BrowseSort =
  | 'default'
  | 'ascending'
  | 'descending'
  | 'yearAscending'
  | 'yearDescending'
  | 'durationAscending'
  | 'durationDescending'
  | 'sizeAscending'
  | 'sizeDescending'
  | 'modifiedAscending'
  | 'modifiedDescending'

export function visibleNodes(
  nodes: readonly BrowseNode[],
  query: string,
  sort: BrowseSort,
  language: string,
) {
  const term = query.trim().toLowerCase()
  const matches = term ? nodes.filter((node) => node.title.toLowerCase().includes(term)) : nodes
  if (sort === 'default') return matches
  if (sort !== 'ascending' && sort !== 'descending') {
    const value = (node: BrowseNode) => {
      if (sort.startsWith('modified')) return node.modifiedAt
      if (node.type !== 'video') return undefined
      if (sort.startsWith('year')) return node.year
      if (sort.startsWith('duration')) return node.duration
      return node.size
    }
    const ascending = sort.endsWith('Ascending')
    return [...matches].sort((a, b) => {
      const left = value(a)
      const right = value(b)
      // 缺少属性的条目在两个方向都稳定排在末尾。
      if (left == null || right == null) return Number(left == null) - Number(right == null)
      return ascending ? left - right : right - left
    })
  }
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' })
  return [...matches].sort(
    (a, b) => (sort === 'ascending' ? 1 : -1) * collator.compare(a.title, b.title),
  )
}
