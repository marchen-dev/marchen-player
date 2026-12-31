import type { ServiceDeps, VideoInfo } from '@marchen-dev/player-loading'
import { PlayerLoadingService } from '@marchen-dev/player-loading'
import { MediaSourceError } from '@marchen-dev/shared/media-sources'
import { firstValueFrom } from 'rxjs'
import { filter } from 'rxjs/operators'
import { describe, expect, it, vi } from 'vitest'

const video: VideoInfo = {
  source: {
    kind: 'provider-item',
    hash: 'provider:s:e',
    sourceId: 's',
    provider: 'webdav',
    itemRef: 'e',
    name: 'EP01.mkv',
    size: 3,
  },
  hash: 'provider:s:e',
  name: 'EP01.mkv',
  size: 3,
  playList: [],
}

function setup(importFromProvider: NonNullable<ServiceDeps['importer']['importFromProvider']>) {
  const deps: ServiceDeps = {
    api: {
      match: vi.fn(async () => ({ isMatched: false, matches: [] })),
      getDanmu: vi.fn(),
    },
    cache: {
      get: vi.fn(async () => null),
      set: vi.fn(async () => {}),
      clear: vi.fn(async () => {}),
      isStale: vi.fn(async () => false),
    },
    importer: {
      importFromFile: vi.fn(),
      importFromPath: vi.fn(),
      importFromProvider: vi.fn(importFromProvider),
    },
    history: { save: vi.fn(async () => {}), get: vi.fn(async () => null) },
  }
  return { deps, service: new PlayerLoadingService(deps) }
}

describe('媒体源加载命令', () => {
  it('经 importer 导入，没有识别前缀时交给用户手动匹配', async () => {
    const { deps, service } = setup(async () => video)
    service.loadFromProvider('s', 'e')
    const state = await firstValueFrom(
      service.state$.pipe(filter((next) => next.step === 'waiting_user')),
    )
    expect(deps.importer.importFromProvider).toHaveBeenCalledWith(
      's',
      'e',
      expect.any(AbortSignal),
      false,
    )
    expect(state.step === 'waiting_user' && state.video.hash).toBe('provider:s:e')
    expect(deps.api.match).not.toHaveBeenCalled()
    service.destroy()
  })

  it('从头播放仅影响当前加载，不修改导入结果或下一次续播', async () => {
    const { service } = setup(async () => video)
    for (const restart of [true, false]) {
      service.loadFromProvider('s', 'e', restart)
      const state = await firstValueFrom(
        service.state$.pipe(filter((next) => next.step === 'waiting_user')),
      )
      expect(Boolean(state.step === 'waiting_user' && state.video.startFromBeginning)).toBe(restart)
    }
    expect(video.startFromBeginning).toBeUndefined()
    service.destroy()
  })

  it('有识别前缀时按前缀 hash 匹配', async () => {
    const { deps, service } = setup(async () => ({ ...video, matchHash: 'a'.repeat(32) }))
    service.loadFromProvider('s', 'e')
    await firstValueFrom(service.state$.pipe(filter((next) => next.step === 'waiting_user')))
    expect(deps.api.match).toHaveBeenCalledWith(
      { hash: 'a'.repeat(32), size: 3, name: 'EP01.mkv' },
      expect.any(AbortSignal),
    )
  })

  it('打开失败时错误状态保留请求，供界面重试', async () => {
    const { service } = setup(async () => {
      throw new MediaSourceError('auth_failed')
    })
    service.loadFromProvider('s', 'e')
    const state = await firstValueFrom(service.state$.pipe(filter((next) => next.step === 'error')))
    expect(state.step === 'error' && state.providerRequest).toEqual({ sourceId: 's', itemRef: 'e' })
  })
})

it.each(['success', 'timeout', 'cancel'])('优先播放时先 ready 再等指纹：%s', async (scenario) => {
  const { service, deps } = setup(async () => video)
  deps.policy = { playFirst: () => true }
  let resolve!: (value?: string) => void
  const pending = new Promise<string | undefined>((done) => {
    resolve = done
  })
  deps.importer.waitForMatchHash = vi.fn(() => pending)
  service.loadFromProvider('s', 'e')
  await vi.waitFor(() => expect(deps.importer.waitForMatchHash).toHaveBeenCalledOnce())
  expect(service.currentState).toMatchObject({ step: 'ready', background: { phase: 'matching' } })
  expect(deps.api.match).not.toHaveBeenCalled()
  if (scenario === 'cancel') service.cancel()
  resolve(scenario === 'timeout' ? undefined : 'b'.repeat(32))
  if (scenario === 'cancel') {
    await new Promise((done) => setTimeout(done, 0))
    expect(service.currentState.step).toBe('idle')
  } else {
    await vi.waitFor(() =>
      expect(service.currentState).toMatchObject({ step: 'ready', danmakuStatus: 'unmatched' }),
    )
  }
  if (scenario === 'success')
    expect(deps.api.match).toHaveBeenCalledWith(
      expect.objectContaining({ hash: 'b'.repeat(32) }),
      expect.any(AbortSignal),
    )
  else expect(deps.api.match).not.toHaveBeenCalled()
  service.destroy()
})

it('快速起播只在当前远程会话生效，切换开关、重试和取消不会串用旧会话', async () => {
  const { service, deps } = setup(async () => video)
  let enabled = true
  deps.policy = { playFirst: () => enabled }
  service.loadFromProvider('s', 'e')
  const id = service.sessionId
  expect(service.remotePlayFirstSession).toBe(id)
  enabled = false
  await firstValueFrom(service.state$.pipe(filter((s) => s.step === 'ready')))
  expect(service.remotePlayFirstSession).toBe(id)
  service.cancel()
  expect(service.remotePlayFirstSession).toBeNull()
  service.loadFromProvider('s', 'e')
  expect(service.remotePlayFirstSession).toBeNull()
  enabled = true
  deps.importer.importFromUrl = vi.fn(async () => video)
  service.loadFromUrl('https://example.com/test.mkv')
  expect(service.remotePlayFirstSession).toBe(service.sessionId)
  expect(service.remotePlayFirstSession).not.toBe(id)
  service.loadFromPath('local.mkv')
  expect(service.remotePlayFirstSession).toBeNull()
  service.destroy()
})
