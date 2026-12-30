import type { ErrorContext } from '../contracts'

import type { OutboxItem, OutboxStorage } from '../outbox'
import { MediaSourceError } from '@marchen-dev/shared/media-sources'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { boundTelemetryString, boundTelemetryValue } from '../bound'
import {
  configureTelemetry,
  createCompositeTelemetryClient,
  createNoopTelemetryClient,
  telemetry,
} from '../client'
import { createTelemetryContextStore } from '../context'
import { captureExceptionOnce } from '../error-dedupe'
import { configureFeatureFlagReader, getFeatureFlag } from '../flags'
import { getOrCreateWebInstallId, resetWebInstallId } from '../identity'
import { captureStablePageView, resetPageViewStateForTest } from '../navigation'
import { reportOperationalError } from '../operational-errors'
import { OUTBOX_MAX_AGE_MS, OUTBOX_MAX_ITEMS, TelemetryOutbox } from '../outbox'
import { createReactRootErrorHandlers } from '../react-errors'
import { installStableRouterTracing, normalizeTelemetryRoute } from '../sentry/router-tracing'

const context = () => ({
  release: 'Marchen@1.0.0+abc',
  dist: 'web',
  version: '1.0.0',
  commit: 'abc',
  environment: 'development' as const,
  app_target: 'web' as const,
  runtime: 'renderer' as const,
  platform: 'darwin',
  arch: 'arm64',
  app_session_id: 'app-session',
})

afterEach(() => {
  configureTelemetry({ client: createNoopTelemetryClient(), contextProvider: context })
  vi.restoreAllMocks()
  resetPageViewStateForTest()
  configureFeatureFlagReader()
})

describe('telemetry facade', () => {
  it('adds common context to typed events', () => {
    const capture = vi.fn()
    configureTelemetry({
      contextProvider: context,
      client: { ...createNoopTelemetryClient(), capture },
    })

    telemetry.capture('page_viewed', { route: '/player' })

    expect(capture).toHaveBeenCalledWith(
      'page_viewed',
      expect.objectContaining({ route: '/player', release: 'Marchen@1.0.0+abc' }),
    )
  })

  it('keeps explicit structured logs separate from exceptions', () => {
    const log = vi.fn()
    const captureException = vi.fn()
    configureTelemetry({
      contextProvider: context,
      client: { ...createNoopTelemetryClient(), log, captureException },
    })

    telemetry.log({ level: 'warning', message: '已降级继续播放', data: { mode: 'direct' } })

    expect(log).toHaveBeenCalledOnce()
    expect(captureException).not.toHaveBeenCalled()
  })

  it('continues business work when a client span fails to initialize', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const run = vi.fn(() => 'done')
    configureTelemetry({
      contextProvider: context,
      client: {
        ...createNoopTelemetryClient(),
        startSpan: () => {
          throw new Error('sdk unavailable')
        },
      },
    })

    expect(telemetry.startSpan({ name: 'load', op: 'test' }, run)).toBe('done')
    expect(run).toHaveBeenCalledOnce()
  })

  it('lets the tracing owner create a span and executes business work once', () => {
    const run = vi.fn(() => 'done')
    const startSpan = vi.fn()
    const owner = createNoopTelemetryClient()
    owner.startSpan = (span, callback) => {
      startSpan(span)
      return callback()
    }
    const composite = createCompositeTelemetryClient([owner, createNoopTelemetryClient()])

    expect(composite.startSpan({ name: 'prepare', op: 'player.prepare' }, run)).toBe('done')
    expect(startSpan).toHaveBeenCalledOnce()
    expect(run).toHaveBeenCalledOnce()
  })
})

describe('operational error mapping', () => {
  it('uses stable fingerprints and keeps expected cancellation out of issues', () => {
    const captureException = vi.fn()
    const log = vi.fn()
    configureTelemetry({
      contextProvider: context,
      client: { ...createNoopTelemetryClient(), captureException, log },
    })

    reportOperationalError('player', 'seek', {
      code: 'cancelled',
      message: 'seek cancelled',
    })
    reportOperationalError(
      'player',
      'load',
      Object.assign(new Error('decode failed'), { code: 'decode' }),
    )

    expect(log).toHaveBeenCalledOnce()
    expect(captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        errorCode: 'PLAYER_DECODE',
        fingerprint: ['operational', 'player', 'PLAYER_DECODE'],
      }),
    )
  })

  it('媒体源的用户环境类失败只记日志，自身缺陷类失败仍上报异常', () => {
    const captureException = vi.fn()
    const log = vi.fn()
    configureTelemetry({
      contextProvider: context,
      client: { ...createNoopTelemetryClient(), captureException, log },
    })

    reportOperationalError('ipc', 'media_source_browse', new MediaSourceError('unreachable'))
    reportOperationalError('ipc', 'media_source_add', new MediaSourceError('auth_failed'))
    expect(captureException).not.toHaveBeenCalled()
    expect(log).toHaveBeenCalledTimes(2)

    reportOperationalError('ipc', 'media_source_open', new MediaSourceError('invalid_response'))
    expect(captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({ errorCode: 'IPC_INVALID_RESPONSE' }),
    )
    // 只认 MediaSourceError：其他领域里同名的 code 不受影响
    reportOperationalError('ipc', 'other', Object.assign(new Error('x'), { code: 'not_found' }))
    expect(captureException).toHaveBeenCalledTimes(2)
  })
})

describe('react root error classification', () => {
  it('separates uncaught, caught and recoverable mechanisms', () => {
    const capture = vi.fn<(error: unknown, context: ErrorContext) => string | undefined>(
      () => 'event-id',
    )
    const handlers = createReactRootErrorHandlers(capture)
    const info = { componentStack: '\n at Test' }

    handlers.onUncaughtError(new Error('uncaught'), info)
    handlers.onCaughtError(new Error('caught'), info)
    handlers.onRecoverableError(new Error('recoverable'), info)

    expect(capture.mock.calls.map(([, value]) => value)).toEqual([
      expect.objectContaining({ handled: false, mechanism: 'react.uncaught', level: 'fatal' }),
      expect.objectContaining({ handled: true, mechanism: 'react.caught', level: 'error' }),
      expect.objectContaining({
        handled: true,
        mechanism: 'react.recoverable',
        level: 'warning',
      }),
    ])
  })

  it('captures the same React/route error object only once', () => {
    const capture = vi.fn<(error: unknown, context: ErrorContext) => string | undefined>(
      () => 'event-id',
    )
    const error = new Error('same error')

    captureExceptionOnce(error, { mechanism: 'react.caught' }, capture)
    captureExceptionOnce(error, { mechanism: 'react-router.error' }, capture)

    expect(capture).toHaveBeenCalledOnce()
  })
})

describe('telemetry context', () => {
  it('keeps app session stable and updates identity/playback context', () => {
    const store = createTelemetryContextStore({
      runtime: 'renderer',
      platform: 'darwin',
      arch: 'arm64',
      appSessionId: 'app-session',
      build: {
        target: 'electron',
        release: 'release',
        dist: 'darwin-arm64',
        commit: 'abc',
        version: '1.0.0',
        environment: 'production',
      },
    })

    store.setInstallId('install')
    store.setPlaybackSessionId('playback')

    expect(store.get()).toMatchObject({
      install_id: 'install',
      app_session_id: 'app-session',
      playback_session_id: 'playback',
      app_target: 'electron',
    })
  })

  it('界面语言在每次取公共属性时现取', () => {
    let language = 'zh-CN'
    const store = createTelemetryContextStore({
      runtime: 'renderer',
      platform: 'web',
      arch: 'browser',
      language: () => language,
    })
    expect(store.get().ui_language).toBe('zh-CN')
    language = 'en'
    expect(store.get().ui_language).toBe('en')
  })

  it('没有提供界面语言时不带该属性', () => {
    const store = createTelemetryContextStore({
      runtime: 'main',
      platform: 'darwin',
      arch: 'arm64',
    })
    expect(store.get().ui_language).toBeUndefined()
  })

  it('creates a new app session for every store', () => {
    const options = { runtime: 'renderer' as const, platform: 'web', arch: 'browser' }
    expect(createTelemetryContextStore(options).appSessionId).not.toBe(
      createTelemetryContextStore(options).appSessionId,
    )
  })
})

describe('stable router tracing', () => {
  it('uses stable route names for HashRouter page loads and navigations', () => {
    let listener: ((state: { location: { pathname: string } }) => void) | undefined
    const pageLoad = vi.fn()
    const navigation = vi.fn()
    const router = {
      state: { location: { pathname: '/' } },
      subscribe(callback: typeof listener) {
        listener = callback
        return () => {}
      },
    }

    installStableRouterTracing(router, { pageLoad, navigation })
    listener?.({ location: { pathname: '/library' } })
    listener?.({ location: { pathname: '/library' } })

    expect(pageLoad).toHaveBeenCalledWith('/player')
    expect(navigation).toHaveBeenCalledOnce()
    expect(navigation).toHaveBeenCalledWith('/library')
    expect(normalizeTelemetryRoute('/media-sources')).toBe('/media-sources')
    expect(normalizeTelemetryRoute('/unexpected/path')).toBe('/unknown')
  })
})

describe('stable page views', () => {
  it('emits one initial page view and suppresses duplicate stable routes', () => {
    const capture = vi.fn()
    configureTelemetry({
      contextProvider: context,
      client: { ...createNoopTelemetryClient(), capture },
    })

    expect(captureStablePageView('/player')).toBe(true)
    expect(captureStablePageView('/player')).toBe(false)
    expect(captureStablePageView('/settings/general')).toBe(true)

    expect(capture).toHaveBeenCalledTimes(2)
    expect(capture).toHaveBeenLastCalledWith(
      'page_viewed',
      expect.objectContaining({ route: '/settings/general', previous_route: '/player' }),
    )
  })
})

describe('non-critical feature flags', () => {
  it('falls back locally when the provider is missing or throws', () => {
    expect(getFeatureFlag('player-control-hints')).toBe(true)
    configureFeatureFlagReader(() => {
      throw new Error('offline')
    })
    expect(getFeatureFlag('compact-library-cards')).toBe(false)
    configureFeatureFlagReader(() => 'variant-b')
    expect(getFeatureFlag('settings-ai-badge')).toBe('variant-b')
  })
})

describe('critical event outbox', () => {
  const memoryStorage = () => {
    const values = new Map<string, OutboxItem>()
    const storage: OutboxStorage = {
      list: async () => [...values.values()],
      put: async (item) => void values.set(item.id, item),
      delete: async (id) => void values.delete(id),
      clear: async () => void values.clear(),
    }
    return { storage, values }
  }

  it('同一实例连续触发发送时，每条试玩事件只提交一次', async () => {
    const { storage } = memoryStorage()
    const outbox = new TelemetryOutbox(storage)
    const send = vi.fn(async (_item: OutboxItem) => true)
    await outbox.enqueue('playback_failed', { entry_source: 'site_embed', demo_id: 'first' })
    await outbox.enqueue('sample_load_failed', { entry_source: 'site_embed', demo_id: 'first' })
    await Promise.all([outbox.drain(send), outbox.drain(send)])
    expect(send.mock.calls.map(([item]) => item.name)).toEqual([
      'playback_failed',
      'sample_load_failed',
    ])
  })

  it('adds an insert id, retries without duplication and clears after success', async () => {
    let now = 1_000
    const { storage, values } = memoryStorage()
    const outbox = new TelemetryOutbox(storage, () => now)
    const item = await outbox.enqueue('app_session_started', {}, crypto.randomUUID())
    const send = vi.fn(async () => false)

    await outbox.drain(send)
    expect(values.get(item.id)).toMatchObject({ attempts: 1 })
    expect(item.properties.$insert_id).toBe(item.id)

    now += 4_000
    send.mockResolvedValue(true)
    await outbox.drain(send)
    expect(values.size).toBe(0)
  })

  it('evicts oldest and expired records at the configured boundaries', async () => {
    let now = OUTBOX_MAX_AGE_MS + 10
    const { storage, values } = memoryStorage()
    const outbox = new TelemetryOutbox(storage, () => now)
    values.set('expired', {
      id: 'expired',
      name: 'app_session_started',
      properties: {},
      createdAt: 0,
      attempts: 0,
      nextAttemptAt: 0,
    })
    for (let index = 0; index <= OUTBOX_MAX_ITEMS; index += 1) {
      now += 1
      await outbox.enqueue('app_session_started', {}, `id-${index}`)
    }

    expect(values.has('expired')).toBe(false)
    expect(values.size).toBe(OUTBOX_MAX_ITEMS)
    expect(values.has('id-0')).toBe(false)
    expect(outbox.getDroppedCount()).toBe(2)
  })
})

describe('web install identity', () => {
  it('persists until the application resets it', () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    }
    const first = getOrCreateWebInstallId(storage)

    expect(getOrCreateWebInstallId(storage)).toBe(first)
    resetWebInstallId(storage)
    expect(getOrCreateWebInstallId(storage)).not.toBe(first)
  })
})

describe('telemetry bounds', () => {
  it('keeps secrets, URLs and paths intact without redaction', () => {
    const input = {
      apiKey: 'secret',
      headers: { Authorization: 'Bearer secret' },
      url: 'https://user:password@example.com/video.mkv?token=abc',
      media: 'marchen://media/lease-id',
      filePath: '/Users/example/video.mkv',
    }

    expect(boundTelemetryValue(input)).toEqual({ value: input, truncated: false })
  })

  it('marks truncated strings', () => {
    expect(boundTelemetryString('abcdef', 3)).toEqual({ value: 'abc…[Truncated]', truncated: true })
  })

  it('handles circular objects and bounded collections', () => {
    const circular: Record<string, unknown> = { values: [1, 2, 3] }
    circular.self = circular

    const result = boundTelemetryValue(circular, { maxArrayLength: 2 })

    expect(result.truncated).toBe(true)
    expect(result.value).toEqual({ values: [1, 2], self: '[Circular]' })
  })
})
