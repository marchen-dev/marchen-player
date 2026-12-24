import type { BrowseNode } from '@marchen/shared/media-sources'
import {
  formatDuration,
  formatSize,
  pickBrowseView,
  visibleNodes,
} from '@renderer/page/media-sources/view'
import { describe, expect, it } from 'vitest'

const node = (patch: Partial<BrowseNode> & Pick<BrowseNode, 'type'>): BrowseNode =>
  ({ ref: Math.random().toString(), title: 't', ...patch }) as BrowseNode

describe('媒体源视图规则', () => {
  it('媒体库、剧集、季与电影用网格', () => {
    expect(pickBrowseView([node({ type: 'collection' }), node({ type: 'collection' })])).toBe(
      'grid',
    )
    expect(pickBrowseView([node({ type: 'series' }), node({ type: 'series' })])).toBe('grid')
    expect(pickBrowseView([node({ type: 'video', poster: true })])).toBe('grid')
  })

  it('单集、文件、普通文件夹用列表', () => {
    expect(pickBrowseView([node({ type: 'video' }), node({ type: 'video' })])).toBe('list')
    expect(pickBrowseView([node({ type: 'folder' }), node({ type: 'video' })])).toBe('list')
    expect(pickBrowseView([])).toBe('list')
  })

  it('按多数决定，混合层级不被少数海报带偏', () => {
    expect(
      pickBrowseView([
        node({ type: 'series' }),
        node({ type: 'folder' }),
        node({ type: 'folder' }),
      ]),
    ).toBe('list')
  })

  it('时长与大小格式', () => {
    expect(formatDuration(1450)).toBe('24:10')
    expect(formatDuration(6723)).toBe('1:52:03')
    expect(formatSize(1536 * 1024 * 1024)).toBe('1.5 GB')
    expect(formatSize(512)).toBe('512 B')
  })
})

describe('当前目录搜索和排序', () => {
  const nodes = ['Episode 10', '番剧', 'episode 2'].map((title) => node({ type: 'video', title }))
  it('忽略大小写和首尾空格，支持中文与无匹配结果', () => {
    expect(visibleNodes(nodes, ' EPISODE ', 'default', 'en')).toEqual([nodes[0], nodes[2]])
    expect(visibleNodes(nodes, '番', 'default', 'zh-CN')).toEqual([nodes[1]])
    expect(visibleNodes(nodes, '无匹配', 'default', 'zh-CN')).toEqual([])
  })
  it('按数字自然排序，不改写服务器顺序', () => {
    expect(visibleNodes(nodes, 'episode', 'ascending', 'en')).toEqual([nodes[2], nodes[0]])
    expect(visibleNodes(nodes, 'episode', 'descending', 'en')).toEqual([nodes[0], nodes[2]])
    expect(visibleNodes(nodes, '', 'default', 'en')).toBe(nodes)
  })
})
