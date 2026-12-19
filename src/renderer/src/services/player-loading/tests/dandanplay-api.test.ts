import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { SAMPLE } from '@renderer/services/sample/manifest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DandanplayAPI } from '../adapters/dandanplay-api'

vi.mock('@renderer/services/telemetry/operational-errors', () => ({
  reportOperationalError: vi.fn(),
}))

const api = vi.hoisted(() => ({ match: vi.fn(), comment: vi.fn() }))
vi.mock('@renderer/request', () => ({
  apiClient: { match: { postVideoEpisodeId: api.match }, comment: { getDanmu: api.comment } },
}))

describe('加载请求的业务失败与取消', () => {
  it('hTTP 200 的匹配业务失败必须进入恢复流程', async () => {
    api.match.mockResolvedValueOnce({
      success: false,
      errorCode: 100,
      errorMessage: '匹配服务暂不可用',
    })
    await expect(
      new DandanplayAPI().match({ hash: 'abc', size: 10, name: 'a.mp4' }),
    ).rejects.toThrow('匹配服务暂不可用')
  })
  it('弹幕业务失败与合法零条结果不同，取消信号传到统一客户端', async () => {
    const signal = new AbortController().signal
    const adapter = new DandanplayAPI()
    api.comment
      .mockResolvedValueOnce({ success: false, errorMessage: '弹幕服务暂不可用' })
      .mockResolvedValueOnce({ success: true, count: 0, comments: [] })
    await expect(adapter.getDanmu(1, { withRelated: true, signal })).rejects.toThrow(
      '弹幕服务暂不可用',
    )
    expect(api.comment).toHaveBeenLastCalledWith(1, { withRelated: true }, { signal, silent: true })
    await expect(adapter.getDanmu(1, { withRelated: true })).resolves.toEqual({
      count: 0,
      comments: [],
    })
  })
})

describe('示例弹幕快照', () => {
  afterEach(() => vi.unstubAllGlobals())

  it.each([true, false])('读取项目中的快照，浏览器已解压=%s', async (decoded) => {
    const file = readFileSync(`src/renderer/web-public/samples/${SAMPLE.id}.danmaku.json.gz`)
    const request = vi
      .fn()
      .mockResolvedValue(new Response(new Uint8Array(decoded ? gunzipSync(file) : file)))
    vi.stubGlobal('fetch', request)
    api.comment.mockClear()
    const result = await new DandanplayAPI().getDanmu(SAMPLE.match.episodeId, {
      withRelated: true,
      sampleSnapshot: true,
    })
    expect(request).toHaveBeenCalledWith(`/samples/${SAMPLE.id}.danmaku.json.gz`, expect.anything())
    expect(result.count).toBeGreaterThan(0)
    expect(result.comments).toHaveLength(result.count)
    expect(api.comment).not.toHaveBeenCalled()
  })

  it('缺失快照时不回退到在线接口', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 404 })))
    api.comment.mockClear()
    await expect(
      new DandanplayAPI().getDanmu(SAMPLE.match.episodeId, {
        withRelated: true,
        sampleSnapshot: true,
      }),
    ).rejects.toThrow('404')
    expect(api.comment).not.toHaveBeenCalled()
  })
})
