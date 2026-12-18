/**
 * 示例视频加载：跳过识别与匹配，按预设剧集加载弹幕，不写入任何历史
 */

import type { VideoInfo } from '../src/types'
import { filter, firstValueFrom, take, timeout } from 'rxjs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PlayerLoadingService } from '../src/service'
import { getPersistentMediaSource } from '../src/types'
import { createMockDeps } from './helpers/mock-ports'

const sampleVideo: VideoInfo = {
  source: {
    kind: 'sample',
    sampleId: 'demo',
    url: 'https://assets.example.com/samples/v1/demo.mp4',
    hash: 'sample:v1:demo',
    name: 'demo.mp4',
    size: 1024,
  },
  hash: 'sample:v1:demo',
  size: 1024,
  name: 'demo.mp4',
  playList: [],
}
const match = { episodeId: 42, animeId: 4, animeTitle: '示例', episodeTitle: '第1话' }

describe('示例视频加载', () => {
  let service: PlayerLoadingService
  afterEach(() => service?.destroy())

  it('不识别、不匹配，直接按预设剧集加载弹幕并进入 ready，匹配来源记为 sample', async () => {
    const deps = createMockDeps()
    service = new PlayerLoadingService(deps)
    service.loadSample(sampleVideo, match)
    const ready = await firstValueFrom(
      service.state$.pipe(
        filter((state) => state.step === 'ready'),
        take(1),
        timeout(3000),
      ),
    )
    expect(ready.step === 'ready' && ready.matchOrigin).toBe('sample')
    expect(ready.step === 'ready' && ready.match.episodeId).toBe(42)
    expect(deps.api.match).not.toHaveBeenCalled()
    expect(deps.api.getDanmu).toHaveBeenCalledWith(42, expect.anything())
    expect(deps.importer.importFromFile).not.toHaveBeenCalled()
  })

  it('加载与重新匹配都不写入历史', async () => {
    const deps = createMockDeps()
    service = new PlayerLoadingService(deps)
    service.loadSample(sampleVideo, match)
    await vi.waitFor(() => expect(service.currentState.step).toBe('ready'))
    service.rematch({ ...match, episodeId: 43 })
    await vi.waitFor(() =>
      expect(service.currentState.step === 'ready' && service.currentState.match.episodeId).toBe(
        43,
      ),
    )
    expect(deps.history.save).not.toHaveBeenCalled()
  })

  it('示例来源没有可持久化的形式', () => {
    expect(getPersistentMediaSource(sampleVideo)).toBeUndefined()
  })
})
