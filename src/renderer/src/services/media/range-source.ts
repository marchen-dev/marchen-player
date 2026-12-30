import type { SubtitleSource } from './subtitles/matroska'

import { ByteSourceError } from '@marchen-dev/player'

function rangeFailure(response: Response, etag: string) {
  const status = response.status
  const changed =
    status === 412 ||
    (status === 206 && response.headers.has('ETag') && response.headers.get('ETag') !== etag)
  const retryable =
    response.headers.get('X-Marchen-Retry-Exhausted') !== '1' &&
    (status === 408 || status === 429 || status >= 500)
  return new ByteSourceError(
    changed ? 'source_changed' : response.ok || status === 416 ? 'range' : 'network',
    changed
      ? '媒体文件已变化，请重新打开'
      : !response.ok && status !== 416
        ? `远程媒体请求失败（${status}）`
        : '媒体 Range 响应无效',
    { httpStatus: status, retryable },
  )
}

/**
 * URL 来自平台授权租约；不接受服务端忽略 Range 后下载整部影片。
 *
 * conditional 为 false 时分段请求不带 If-Match：只剩 Range（跨域安全请求头），浏览器不再为每段发预检。
 * 用于内容不可变的公开地址（示例视频，带版本号的路径），文件被替换仍能由响应 ETag 的比对发现。
 */
export async function openRangeSource(
  url: string,
  signal?: AbortSignal,
  onProgress?: (received: number, total: number) => void,
  { conditional = true }: { conditional?: boolean } = {},
): Promise<SubtitleSource> {
  const head = await fetch(url, { method: 'HEAD', signal })
  if (!head.ok) throw new Error(`媒体来源不可用（${head.status}）`)
  const length = head.headers.get('Content-Length')
  const size = length === null ? NaN : Number(length)
  const etag = head.headers.get('ETag')
  if (!Number.isSafeInteger(size) || size < 0 || !etag)
    throw new Error('媒体来源缺少长度或版本信息')
  return {
    size,
    read: async (start, end, readSignal) => {
      const combined =
        signal && readSignal ? AbortSignal.any([signal, readSignal]) : (signal ?? readSignal)
      combined?.throwIfAborted()
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start < 0 ||
        end < start ||
        end > size
      )
        throw new Error('媒体范围越界')
      if (start === end) return new Uint8Array()
      if (end - start > 32 * 1024 * 1024) throw new Error('单次读取超过预算')
      try {
        const response = await fetch(url, {
          headers: conditional
            ? { Range: `bytes=${start}-${end - 1}`, 'If-Match': etag }
            : { Range: `bytes=${start}-${end - 1}` },
          signal: combined,
        })
        if (
          response.status !== 206 ||
          response.headers.get('Content-Range') !== `bytes ${start}-${end - 1}/${size}` ||
          response.headers.get('ETag') !== etag
        ) {
          await response.body?.cancel()
          throw rangeFailure(response, etag)
        }
        // 流式限定响应体，防止声明长度正确但实际返回整部文件。
        const reader = response.body?.getReader()
        if (!reader) throw new ByteSourceError('range', '媒体响应为空')
        const output = new Uint8Array(end - start)
        let offset = 0
        onProgress?.(0, output.length)
        try {
          while (true) {
            const { done, value } = await reader.read()
            if (done) break
            if (offset + value.length > output.length)
              throw new ByteSourceError('range', '媒体响应超过请求范围')
            output.set(value, offset)
            offset += value.length
            onProgress?.(offset, output.length)
          }
          combined?.throwIfAborted()
          if (offset !== output.length)
            throw new ByteSourceError('network', '媒体响应短读', { retryable: true })
          return output
        } finally {
          await reader.cancel()
          reader.releaseLock()
        }
      } catch (error) {
        combined?.throwIfAborted()
        if (
          error instanceof ByteSourceError ||
          (error instanceof Error && error.name === 'AbortError')
        )
          throw error
        throw new ByteSourceError(
          'network',
          error instanceof Error ? error.message : '媒体连接中断',
          { retryable: true },
        )
      }
    },
  }
}
