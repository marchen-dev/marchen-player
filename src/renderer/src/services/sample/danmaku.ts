import type { CommentsData } from '@marchen-dev/player-loading'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { SAMPLE } from './manifest'

/** 仅在示例开播时读取。部署端可能为 .gz 设置 Content-Encoding，浏览器会先自动解压。 */
export async function loadSampleDanmaku(
  episodeId: number,
  signal?: AbortSignal,
): Promise<CommentsData> {
  try {
    if (episodeId !== SAMPLE.match.episodeId) throw new Error('示例弹幕与剧集不匹配')
    const response = await fetch(`/samples/${SAMPLE.id}.danmaku.json.gz`, {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
        : AbortSignal.timeout(15000),
    })
    if (!response.ok) throw new Error(`示例弹幕读取失败 HTTP ${response.status}`)
    const buffer = await response.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    const data: CommentsData =
      bytes[0] === 0x1F && bytes[1] === 0x8B
        ? await new Response(
            new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip')),
          ).json()
        : JSON.parse(new TextDecoder().decode(buffer))
    if (
      !Array.isArray(data?.comments) ||
      !data.count ||
      data.count !== data.comments.length ||
      !data.comments.every(
        (item) =>
          Number.isFinite(item?.cid) && typeof item.m === 'string' && typeof item.p === 'string',
      )
    ) {
      throw new Error('示例弹幕数据无效')
    }
    return data
  } catch (error) {
    if (!signal?.aborted) reportOperationalError('player', 'sample_danmaku', error)
    throw error
  }
}
