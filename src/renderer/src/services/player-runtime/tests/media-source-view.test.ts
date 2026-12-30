import type { BrowseNode } from '@marchen-dev/shared/media-sources'
import {
  allColumns,
  fitColumns,
  resizeColumns,
  visibleColumns,
} from '@renderer/page/media-sources/columns'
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
  it('按字节数排序，未知大小的条目稳定排在末尾', () => {
    const small = node({ type: 'video', size: 900 })
    const large = node({ type: 'video', size: 2048 })
    const folder = node({ type: 'folder' })
    const unknown = node({ type: 'video' })
    const input = [folder, large, unknown, small]
    expect(visibleNodes(input, '', 'sizeAscending', 'en')).toEqual([small, large, folder, unknown])
    expect(visibleNodes(input, '', 'sizeDescending', 'en')).toEqual([large, small, folder, unknown])
    expect(input).toEqual([folder, large, unknown, small])
  })
  it('修改时间排序包含文件夹，同时间保持原顺序，缺失时间始终在后', () => {
    const older = node({ type: 'folder', modifiedAt: 0 })
    const newer = node({ type: 'video', modifiedAt: 2000 })
    const same = node({ type: 'video', modifiedAt: 2000 })
    const unknown = node({ type: 'video' })
    const input = [unknown, newer, older, same]
    expect(visibleNodes(input, '', 'modifiedDescending', 'en')).toEqual([
      newer,
      same,
      older,
      unknown,
    ])
    expect(visibleNodes(input, '', 'modifiedAscending', 'en')).toEqual([
      older,
      newer,
      same,
      unknown,
    ])
  })
  it('按数字自然排序，不改写服务器顺序', () => {
    expect(visibleNodes(nodes, 'episode', 'ascending', 'en')).toEqual([nodes[2], nodes[0]])
    expect(visibleNodes(nodes, 'episode', 'descending', 'en')).toEqual([nodes[0], nodes[2]])
    expect(visibleNodes(nodes, '', 'default', 'en')).toBe(nodes)
  })
})

describe('媒体源列宽', () => {
  it('大小和时长紧邻名称，窄窗口先隐藏类型，保留进度和大小', () => {
    expect(visibleColumns(allColumns, 1400)).toEqual([
      'name',
      'size',
      'duration',
      'type',
      'year',
      'modified',
      'progress',
    ])
    expect(visibleColumns(allColumns, 500)).toEqual(['name', 'size', 'progress'])
    expect(visibleColumns(allColumns, 300)).toEqual(['name', 'size'])
  })
  it('逐列借用右侧空间，保持总宽且不修改拖动起点', () => {
    const cols = ['name', 'size', 'type'] as const
    const initial = [500, 120, 100]
    expect(resizeColumns([...cols], initial, 0, 500)).toEqual([550, 94, 76])
    expect(resizeColumns([...cols], initial, 0, -600)).toEqual([192, 428, 100])
    expect(initial).toEqual([500, 120, 100])
  })
  it('窗口变化时保留偏好，空间不足时限制各列最小宽度', () => {
    expect(fitColumns(['name', 'size', 'duration'], 400, [500, 300, 100])).toEqual([192, 108, 100])
    expect(fitColumns(['name', 'size'], 700, [500, 110])).toEqual([590, 110])
    expect(fitColumns(['name', 'size'], 700, [0, NaN])).toEqual([568, 132])
  })
  it('时长、年份按数字排序，缺失值置后', () => {
    const a = node({ type: 'video', duration: 10, year: 2021 })
    const b = node({ type: 'video', duration: 90, year: 2019 })
    const c = node({ type: 'folder' })
    expect(visibleNodes([c, a, b], '', 'durationDescending', 'en')).toEqual([b, a, c])
    expect(visibleNodes([c, a, b], '', 'yearAscending', 'en')).toEqual([b, a, c])
  })
})
