import { afterEach, describe, expect, it, vi } from 'vitest'
import { createWebSourceLifecyclePort, createWebSubtitleCatalogPort } from '../platform/web'
import { asText } from './subtitle-track'

describe('web subtitle catalog lifecycle', () => {
  afterEach(() => vi.restoreAllMocks())

  it('导入 UTF-16 ASS 后渲染 URL 与历史记录都使用解码后的台词', async () => {
    const content = '[Events]\r\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,你好'
    const file = new File([Buffer.from(`\uFEFF${content}`, 'utf16le')], '字幕.ass')
    const catalog = createWebSubtitleCatalogPort(createWebSourceLifecyclePort())
    const track = asText(await catalog.importExternal(file))
    try {
      expect(track.persistenceContent).toBe(content)
      expect(await (await fetch(track.url)).text()).toBe(content)
    } finally {
      track.release?.()
    }
  })

  it('保存原始外挂内容后可在新目录实例恢复，不依赖临时 URL', async () => {
    const content = '1\n00:00:01,000 --> 00:00:02,000\n你好\n'
    const lifecycle = createWebSourceLifecyclePort()
    const first = createWebSubtitleCatalogPort(
      lifecycle,
      async () => new File([content], '字幕.srt'),
    )
    const imported = await first.importExternal()
    expect(asText(imported).persistenceContent).toBe(content)
    imported?.release?.()
    const reopened = createWebSubtitleCatalogPort(lifecycle)
    const restored = await reopened.restoreExternal(
      undefined,
      '字幕.srt',
      'saved',
      asText(imported).persistenceContent,
    )
    const text = await (await fetch(asText(restored).url)).text()
    expect(text).toContain('Dialogue:')
    expect(text).toContain('你好')
    restored.release?.()
    await expect(reopened.restoreExternal(undefined, '丢失.ass')).rejects.toThrow('重新导入')
    lifecycle.dispose()
  })

  it('连续切换时释放旧 URL，重新选择会创建新 URL', async () => {
    vi.spyOn(URL, 'createObjectURL')
      .mockReturnValueOnce('blob:subtitle-1')
      .mockReturnValueOnce('blob:subtitle-2')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const file = new File(['[Script Info]\nScriptType: v4.00+'], 'sample.ass')
    const sourceLifecycle = createWebSourceLifecyclePort()
    const catalog = createWebSubtitleCatalogPort(sourceLifecycle, async () => file)

    const imported = await catalog.importExternal()
    expect(asText(imported).url).toBe('blob:subtitle-1')
    imported?.release?.()

    const video = new File(['video'], 'video.mp4')
    const source = {
      kind: 'web-file' as const,
      file: video,
      hash: 'hash',
      name: video.name,
      size: video.size,
    }
    const descriptor = (await catalog.list(source))[0]!
    const selectedAgain = await catalog.resolve(source, descriptor)
    expect(asText(selectedAgain).url).toBe('blob:subtitle-2')
    selectedAgain.release?.()

    expect(revokeObjectURL.mock.calls).toEqual([['blob:subtitle-1'], ['blob:subtitle-2']])
  })
})

it('损坏的 MKV 在 Web 端 不阻塞历史外挂恢复，取消时保留中止信号', async () => {
  const file = new File([new Uint8Array(8)], 'test.mkv')
  const source = { kind: 'web-file' as const, file, name: file.name, size: file.size, hash: 'a' }
  const lifecycle = createWebSourceLifecyclePort()
  const catalog = createWebSubtitleCatalogPort(lifecycle)
  const failure = vi.fn()
  try {
    await expect(catalog.list(source, AbortSignal.abort(), failure)).rejects.toMatchObject({ name: 'AbortError' })
    expect(failure).not.toHaveBeenCalled()
    expect(await catalog.list(source, undefined, failure)).toEqual([])
    expect(failure).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ reason: 'container_invalid' }))
    const track = await catalog.restoreExternal(undefined, 'saved.srt', 'saved', '1\n00:00:01,000 --> 00:00:02,000\n你好\n')
    expect(await (await fetch(asText(track).url)).text()).toContain('你好')
    track.release?.()
  } finally {
    lifecycle.dispose()
  }
})
