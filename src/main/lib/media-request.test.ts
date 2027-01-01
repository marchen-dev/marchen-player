import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { expect, it, vi } from 'vitest'
import { requestDanmaku, requestMedia } from './media-request'

const mocks = vi.hoisted(() => ({
  request: vi.fn(),
  partition: vi.fn(() => ({ name: 'isolated' })),
}))
vi.mock('electron', () => ({
  net: { request: mocks.request },
  session: { fromPartition: mocks.partition },
}))

const url = 'https://example.test/a.mkv'
function open(
  options: RequestInit = { headers: { Range: 'bytes=0-1', Authorization: 'Basic fixture' } },
) {
  const request = Object.assign(new EventEmitter(), { abort: vi.fn(), end: vi.fn() })
  mocks.request.mockReturnValueOnce(request)
  const controller = new AbortController()
  const result = requestMedia(url, { ...options, signal: controller.signal })
  const response = Object.assign(new PassThrough(), {
    statusCode: 206,
    headers: { 'content-range': 'bytes 0-1/4', 'set-cookie': ['unused=1'] },
  })
  return { request, controller, result, response }
}
it('range 独立分区不使用会话凭证，手动返回重定向', async () => {
  const { request, result } = open()
  expect(mocks.partition).toHaveBeenCalledWith('media-playback', { cache: false })
  expect(mocks.request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      credentials: 'omit',
      redirect: 'manual',
      session: { name: 'isolated' },
      headers: { range: 'bytes=0-1', authorization: 'Basic fixture' },
    }),
  )
  request.emit('redirect', 302, 'GET', 'https://cdn.test/b')
  request.emit('error', new Error('Redirect was cancelled'))
  const r = await result
  expect(r.status).toBe(302)
  expect(r.headers.get('Location')).toBe('https://cdn.test/b')
})
it('按块交付数据，取消后立即结束等待中的读取', async () => {
  const { request, controller, result, response } = open()
  request.emit('response', response)
  const r = await result
  expect(r.url).toBe(url)
  expect(r.headers.has('set-cookie')).toBe(false)
  const reader = r.body!.getReader()
  response.write(Buffer.from([7]))
  expect((await reader.read()).value?.[0]).toBe(7)
  const next = reader.read()
  controller.abort()
  await expect(next).rejects.toMatchObject({ name: 'AbortError' })
  expect(request.abort).toHaveBeenCalledOnce()
})
it('上游忽略 Range 立即停止，避免下载整部视频', async () => {
  const { request, response, result } = open()
  response.statusCode = 200
  request.emit('response', response)
  expect((await result).body).toBeNull()
  expect(request.abort).toHaveBeenCalledOnce()
})

it.each([
  ['POST', 'application/json', '{"Username":"测试","Pw":"密码"}', 200],
  ['PROPFIND', 'application/xml; charset=utf-8', '<propfind>目录</propfind>', 207],
] as const)('发送 %s 的 UTF-8 正文并读取多块响应', async (method, contentType, body, status) => {
  const { request, response, result } = open({
    method,
    body,
    headers: { 'Content-Type': contentType, Depth: '1' },
  })
  expect(mocks.request).toHaveBeenLastCalledWith(
    expect.objectContaining({ method, headers: { 'content-type': contentType, depth: '1' } }),
  )
  expect(request.end).toHaveBeenCalledWith(Buffer.from(body))
  response.statusCode = status
  request.emit('response', response)
  const r = await result
  response.write('测试')
  response.end('完成')
  expect(r.status).toBe(status)
  expect(await r.text()).toBe('测试完成')
})

it('普通海报和字幕 GET 返回二进制，消费者取消时中止网络请求', async () => {
  const { request, response, result } = open({})
  response.statusCode = 200
  request.emit('response', response)
  const reader = (await result).body!.getReader()
  response.write(Buffer.from([0, 255, 123]))
  expect(Array.from((await reader.read()).value!)).toEqual([0, 255, 123])
  await reader.cancel()
  expect(request.abort).toHaveBeenCalledOnce()
})

it('优酷匿名分区只传回任务需要的两条 Cookie，并保持表单编码', async () => {
  const request = Object.assign(new EventEmitter(), { abort: vi.fn(), end: vi.fn() })
  mocks.request.mockReturnValueOnce(request)
  const form = new URLSearchParams({ data: '中文 & +%' })
  const result = requestDanmaku('https://acs.youku.com/h5/test', {
    method: 'POST',
    headers: { Cookie: '_m_h5_tk=fixture', Referer: 'https://v.youku.com/' },
    body: form,
  })
  expect(mocks.partition).toHaveBeenLastCalledWith('danmaku-import', { cache: false })
  expect(mocks.request).toHaveBeenLastCalledWith(
    expect.objectContaining({
      credentials: 'omit',
      redirect: 'manual',
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
        cookie: '_m_h5_tk=fixture',
        referer: 'https://v.youku.com/',
      },
    }),
  )
  expect(request.end).toHaveBeenCalledWith(Buffer.from(form.toString()))
  const response = Object.assign(new PassThrough(), {
    statusCode: 200,
    headers: {
      'set-cookie': [
        '_m_h5_tk=abc; Expires=Wed, 21 Oct 2037 07:28:00 GMT',
        'session=private',
        '_m_h5_tk_enc=def; Secure',
      ],
    },
  })
  request.emit('response', response)
  response.end('{}')
  const r = await result
  expect(r.headers.getSetCookie()).toEqual([
    response.headers['set-cookie'][0],
    response.headers['set-cookie'][2],
  ])
  expect(await r.json()).toEqual({})
})

it.each(['api.bilibili.com', 'comment.bilibili.com', 'openapi.youku.com'])(
  '%s 不读写 Cookie 且拒绝重定向',
  async (host) => {
    const request = Object.assign(new EventEmitter(), { abort: vi.fn(), end: vi.fn() })
    mocks.request.mockReturnValueOnce(request)
    const result = requestDanmaku(`https://${host}/test`, { headers: { Cookie: 'other=private' } })
    expect(mocks.request).toHaveBeenLastCalledWith(
      expect.objectContaining({ credentials: 'omit', headers: {} }),
    )
    request.emit('redirect', 302, 'GET', 'https://other.test/')
    await expect(result).rejects.toBeInstanceOf(TypeError)
  },
)

it('弹幕网络异常不会把原始请求地址传回上层', async () => {
  const request = Object.assign(new EventEmitter(), { abort: vi.fn(), end: vi.fn() })
  mocks.request.mockReturnValueOnce(request)
  const result = requestDanmaku('https://acs.youku.com/test', {})
  request.emit('error', new Error('https://acs.youku.com/?secret=fixture'))
  await expect(result).rejects.toMatchObject({ name: 'TypeError', message: '弹幕网络请求失败' })
})
