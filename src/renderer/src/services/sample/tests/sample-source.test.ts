import { isRemoteKind, isSampleHash, isStreamedKind } from '@marchen-dev/shared/media'
import { describe, expect, it } from 'vitest'
import { supportsEmbeddedSubtitles } from '../../player-runtime/subtitles/source-policy'
import { readSampleAssetsBase } from '../config'
import { SAMPLE } from '../manifest'
import { createSampleVideo, sampleUrl } from '../source'

const BASE = 'https://assets.example.com/marchen/samples'

describe('示例视频来源', () => {
  it('地址由基址、版本与文件名组成，hash 是固定的示例标识', () => {
    const video = createSampleVideo(BASE)
    expect(video.source.kind).toBe('sample')
    expect(sampleUrl(BASE)).toBe(`${BASE}/${SAMPLE.version}/${SAMPLE.file}`)
    expect(isSampleHash(video.hash)).toBe(true)
    expect(video.size).toBe(SAMPLE.size)
  })

  it('按网络来源处理播放策略，但不走主进程租约', () => {
    const { source } = createSampleVideo(BASE)
    expect(isStreamedKind(source)).toBe(true)
    expect(isRemoteKind(source)).toBe(false)
    // 不扫描内嵌字幕，避免多余的远程请求
    expect(supportsEmbeddedSubtitles(source)).toBe(false)
  })

  it('基址可选；填了但不是 HTTPS 时构建失败', () => {
    expect(readSampleAssetsBase({})).toBeNull()
    expect(readSampleAssetsBase({ VITE_SAMPLE_ASSETS_URL: `${BASE}/` })).toBe(BASE)
    expect(() =>
      readSampleAssetsBase({ VITE_SAMPLE_ASSETS_URL: 'http://cdn.example.com' }),
    ).toThrow()
  })
})

describe('示例视频的播放列表', () => {
  it('列表里只有示例这一集，并被识别为正在播放', async () => {
    const { resolvePlaylistNeighbors } = await import('../../player-runtime/history/playlist')
    const { source } = createSampleVideo(BASE)
    const entries = [{ id: source.hash, name: source.name, sample: SAMPLE.id }]
    expect(resolvePlaylistNeighbors(entries, source)).toEqual({
      currentIndex: 0,
      previous: undefined,
      next: undefined,
    })
  })
})
