import type { Readable } from 'node:stream'
import { net, session } from 'electron'

/** 独立内存分区跟随系统代理。手动逐跳创建请求，避免把来源凭证传入跨域重定向。 */
export function requestMedia(url: string, options: RequestInit) {
  return request(url, options, 'media-playback')
}

export function requestDanmaku(url: string, options: RequestInit) {
  return request(url, { ...options, redirect: 'error' }, 'danmaku-import')
}

function request(
  url: string,
  options: RequestInit,
  partition: 'media-playback' | 'danmaku-import',
) {
  const { signal, body } = options
  const anonymous = partition === 'danmaku-import'
  const youku = anonymous && new URL(url).origin === 'https://acs.youku.com'
  const form = body instanceof URLSearchParams
  const payload = form ? body.toString() : body
  const method = options.method?.toUpperCase() ?? 'GET'
  const headers = new Headers(options.headers)
  if (form && !headers.has('content-type'))
    headers.set('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8')
  if (anonymous && !youku) headers.delete('cookie')
  const range = headers.has('Range')
  return new Promise<Response>((resolve, reject) => {
    signal?.throwIfAborted()
    if (payload != null && typeof payload !== 'string')
      throw new TypeError('媒体源请求体只接受文本')
    const request = net.request({
      url,
      method,
      session: session.fromPartition(partition, { cache: false }),
      credentials: 'omit',
      redirect: 'manual',
      headers: Object.fromEntries(headers),
    })
    let output: ReadableStreamDefaultController<Uint8Array> | undefined
    let finished = false
    const finish = () => {
      finished = true
      signal?.removeEventListener('abort', abort)
    }
    const fail = (error: unknown) => {
      if (finished) return
      finish()
      // 保持 fetch 的网络异常语义，避免把临时令牌或签名 URL 暴露给页面。
      if (anonymous && !signal?.aborted) error = new TypeError('弹幕网络请求失败')
      if (output) output.error(error)
      else reject(error)
    }
    const abort = () => {
      fail(signal?.reason)
      request.abort()
    }
    signal?.addEventListener('abort', abort, { once: true })
    request.on('error', fail)
    // 不调用 followRedirect，Electron 会取消原请求。下一跳在 remote-media 中重新校验。
    request.once('redirect', (status, _method, location) => {
      if (options.redirect === 'error') {
        fail(new TypeError('弹幕接口不允许重定向'))
        return
      }
      try {
        finish()
        resolve(new Response(null, { status, headers: { Location: location } }))
      } catch (error) {
        reject(error)
      }
    })
    request.once('response', (response) => {
      if (finished) return
      try {
        const status = response.statusCode
        const result = new Headers()
        for (const [key, value] of Object.entries(response.headers)) {
          if (key.toLowerCase() === 'set-cookie') {
            if (youku)
              for (const cookie of [value].flat()) {
                if (/^_m_h5_tk(?:_enc)?=/.test(cookie)) result.append('set-cookie', cookie)
              }
          } else result.set(key, Array.isArray(value) ? value.join(', ') : value)
        }
        // 忽略 Range 的服务可能返回整部影片，不能让 Chromium 继续下载。
        if (
          (range && status !== 206) ||
          status < 200 ||
          status >= 300 ||
          method === 'HEAD' ||
          status === 204 ||
          status === 205
        ) {
          finish()
          resolve(new Response(null, { status, headers: result }))
          request.abort()
          return
        }
        // Electron 的 IncomingMessage 实现了 Node Readable，类型声明只列出事件。
        const incoming = response as unknown as Readable
        incoming.pause()
        const body = new ReadableStream<Uint8Array>(
          {
            start(controller) {
              output = controller
              response.once('error', fail)
              response.once('end', () => {
                if (finished) return
                finish()
                controller.close()
              })
              response.on('data', (chunk) => {
                if (finished) return
                incoming.pause()
                controller.enqueue(chunk)
              })
            },
            pull() {
              incoming.resume()
            },
            cancel() {
              finish()
              request.abort()
            },
          },
          { highWaterMark: 0 },
        )
        const media = new Response(body, { status, headers: result })
        // 身份校验使用最终地址，不能回退到重定向前的 URL。
        Object.defineProperty(media, 'url', { value: url })
        resolve(media)
      } catch (error) {
        finish()
        request.abort()
        reject(error)
      }
    })
    try {
      request.end(payload == null ? undefined : Buffer.from(payload, 'utf8'))
    } catch (error) {
      fail(error)
      request.abort()
    }
  })
}
