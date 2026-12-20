import { describe, expect, it, vi } from 'vitest'
import { inspectSubtitleFonts, prepareSubtitleFonts } from '../platform/subtitle-fonts'

const ass = (text: string) =>
  [
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize',
    'Style: Default,@Example,40',
    '[Events]',
    'Comment: 0,0,1,Default,,0,0,0,,𠀀',
    `Dialogue: 0,0,1,Default,,0,0,0,,${  text}`,
  ].join('\r\n')

function setup() {
  const face = (family: string) => ({
    family,
    fullName: family,
    postscriptName: `${family  }-Regular`,
    style: 'Regular',
    blob: vi.fn(async () => new Blob([family])),
  })
  const faces = [face('Example'), face('Second'), face('Unused')]
  const options = {
    query: vi.fn(async () => faces),
    fallback: vi.fn(async (_text: string) => ['Second-Regular']),
    onError: vi.fn(),
    converted: false,
  }
  return { faces, options, controller: new AbortController() }
}

describe('字幕系统字体', () => {
  it('中日文及两侧音效符号由内置字体覆盖，忽略注释并识别行内字体', () => {
    const info = inspectSubtitleFonts(ass('⚟测试{\\fnSecond\\fs30}テスト⚞'))
    expect([...info.names]).toEqual(['example', 'second'])
    expect(info.missing).toBe('')
  })

  it('只请求去重的缺字，只读取选中字体，释放临时地址', async () => {
    const { faces, options, controller } = setup()
    const result = await prepareSubtitleFonts(ass('⚟אבאב⚞'), controller.signal, options)
    expect(options.fallback).toHaveBeenCalledWith('אב')
    expect(faces[2].blob).not.toHaveBeenCalled()
    expect(result.fonts).toHaveLength(2)
    const url = result.fonts[0]
    expect(await (await fetch(url)).text()).toBe('Example')
    result.close()
    result.close()
    await expect(fetch(url)).rejects.toThrow()
  })

  it('转换字幕没有缺字时不读取系统字体', async () => {
    const { options, controller } = setup()
    options.converted = true
    await prepareSubtitleFonts(ass('⚟测试⚞'), controller.signal, options)
    expect(options.query).not.toHaveBeenCalled()
  })

  it('回退查询失败仍使用已匹配字体，权限拒绝时保留内置字体', async () => {
    const { options, controller } = setup()
    options.fallback.mockRejectedValueOnce(new Error('探测失败'))
    const result = await prepareSubtitleFonts(ass('אב'), controller.signal, options)
    expect(result.fonts).toHaveLength(1)
    result.close()
    options.query.mockRejectedValueOnce(new Error('权限拒绝'))
    const denied = await prepareSubtitleFonts(ass('אב'), controller.signal, options)
    expect(denied.fonts).toEqual([])
    expect(options.onError).toHaveBeenCalledTimes(2)
  })

  it('切换字幕后放弃尚未完成的探测', async () => {
    const { faces, options, controller } = setup()
    options.fallback.mockImplementationOnce(async () => {
      controller.abort()
      return []
    })
    await expect(prepareSubtitleFonts(ass('אב'), controller.signal, options)).rejects.toMatchObject(
      { name: 'AbortError' },
    )
    expect(faces[0].blob).not.toHaveBeenCalled()
    expect(options.onError).not.toHaveBeenCalled()
  })
})
