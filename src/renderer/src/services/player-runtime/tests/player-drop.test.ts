import { expect, it, vi } from 'vitest'
import { getWebPlaylist, selectFileBatch } from '../../player-loading/file-playlist'
import { classifyPlayerDrop } from '../../player-loading/player-drop'
import { createWebSourceLifecyclePort, createWebSubtitleCatalogPort } from '../platform/web'
import { asText } from './subtitle-track'

const file = (name: string) => new File(['test'], name)

it('字幕和弹幕混合拖入不改变选集，文件扩展名忽略大小写', () => {
  const videos = ['02.mp4', '01.mp4'].map(file)
  selectFileBatch(videos)
  const before = getWebPlaylist()
  const subtitles = ['a.ASS', 'b.ssa', 'c.Srt', 'd.vtt'].map(file)
  const danmaku = ['a.XML', 'b.json'].map(file)
  expect(classifyPlayerDrop([...subtitles, ...danmaku])).toEqual({
    kind: 'tracks',
    subtitles,
    danmaku,
  })
  expect(classifyPlayerDrop([file('note.txt')]).kind).toBe('unsupported')
  expect(getWebPlaylist()).toEqual(before)
  expect(classifyPlayerDrop([...subtitles, ...videos, ...danmaku])).toEqual({
    kind: 'video',
    videos,
  })
})

it('网页端直接使用拖入的文件，不打开选择器，解析失败不留下无效轨道', async () => {
  const picker = vi.fn(async () => null)
  const resources = createWebSourceLifecyclePort()
  const catalog = createWebSubtitleCatalogPort(resources, picker)
  const source = {
    kind: 'web-file' as const,
    hash: 'test',
    file: file('a.mp4'),
    name: 'a.mp4',
    size: 4,
  }
  await expect(catalog.importExternal(file('bad.srt'))).rejects.toThrow()
  expect(await catalog.list(source)).toHaveLength(0)
  const content = 'WEBVTT\n\n00:00:00.000 --> 00:00:03.000\nhello'
  const track = asText(await catalog.importExternal(new File([content], 'test.VTT')))
  expect(picker).not.toHaveBeenCalled()
  expect(track.persistenceContent).toBe(content)
  expect(await (await fetch(track.url)).text()).toContain('Dialogue:')
  track.release?.()
  resources.dispose()
})
