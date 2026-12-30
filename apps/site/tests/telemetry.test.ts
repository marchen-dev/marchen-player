import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ init: vi.fn(), capture: vi.fn() }))
vi.mock('posthog-js', () => ({ default: sdk }))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  vi.stubEnv('VITE_POSTHOG_KEY', 'test')
  vi.stubEnv('VITE_POSTHOG_HOST', 'https://example.invalid')
  vi.stubEnv('VITE_TELEMETRY_DEBUG', 'false')
  vi.stubGlobal('__SITE_VERSION__', '1.0.0')
  vi.stubGlobal('__SITE_PRODUCTION__', true)
  vi.stubGlobal('document', { referrer: 'https://example.org/path' })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('官网埋点', () => {
  it('预览默认不启动 SDK', async () => {
    vi.stubGlobal('__SITE_PRODUCTION__', false)
    const site = await import('../src/telemetry')
    await site.initializeSiteTelemetry('en')
    site.openDemo()
    expect(sdk.init).not.toHaveBeenCalled()
    expect(sdk.capture).not.toHaveBeenCalled()
  })
  it('异步启动保留点击时的试玩归因，下一次打开换新 ID', async () => {
    const site = await import('../src/telemetry')
    const started = site.initializeSiteTelemetry('en')
    const first = site.openDemo()
    site.trackDownload({ os: 'mac', channel: 'github', download_version: '1.0.0' })
    const second = site.openDemo()
    await started
    expect(second).not.toBe(first)
    expect(sdk.capture.mock.calls.map(([name]) => name)).toEqual([
      'site_view',
      'site_demo_opened',
      'site_download_clicked',
      'site_demo_opened',
    ])
    expect(sdk.capture).toHaveBeenCalledWith(
      'site_download_clicked',
      expect.objectContaining({ demo_id: first, demo_opened: true }),
    )
    const config = sdk.init.mock.calls[0][1]
    expect(config.before_send({ event: '$pageview', properties: {} }).properties).toMatchObject({
      app_target: 'site',
      ui_language: 'en',
      environment: 'production',
    })
  })
  it('区块挂载后才观察，达到阈值后取消观察', async () => {
    const site = await import('../src/telemetry')
    await site.initializeSiteTelemetry('zh-CN')
    const target = { dataset: { section: 'demo' } }
    const observe = vi.fn()
    const unobserve = vi.fn()
    const disconnect = vi.fn()
    let notify!: (items: object[]) => void
    vi.stubGlobal('window', globalThis)
    vi.stubGlobal('document', { querySelectorAll: () => [target] })
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof notify) {
          notify = callback
        }
        observe = observe
        unobserve = unobserve
        disconnect = disconnect
      },
    )
    const stop = site.observeSections()
    expect(observe).toHaveBeenCalledWith(target)
    notify([{ target, intersectionRatio: 0.1 }])
    expect(unobserve).not.toHaveBeenCalled()
    notify([{ target, intersectionRatio: 0.25 }])
    expect(unobserve).toHaveBeenCalledWith(target)
    expect(sdk.capture).toHaveBeenCalledWith('site_section_viewed', { section: 'demo' })
    stop?.()
    expect(disconnect).toHaveBeenCalled()
  })
})

describe('官网安装包探测', () => {
  it.each([
    [200, '42', 'r2', 'available'],
    [200, '0', 'github', 'empty'],
    [404, '42', 'github', 'http_error'],
  ])('状态 %i 长度 %s', async (status, size, channel, reason) => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response(null, { status, headers: { 'content-length': size } })),
    )
    const { resolveDownload } = await import('../src/lib/release')
    const result = await resolveDownload('mac', '1.0.0', new AbortController().signal)
    expect(result).toMatchObject({ channel, reason })
    expect(result.href.includes('github.com')).toBe(channel === 'github')
  })
})

describe('官网首页平台推荐', () => {
  it.each([
    ['Linux; Android 16; Mobile', 'Linux aarch64', 5, 'mobile'],
    ['Linux; Android 10; QQ/9 InMagicWin/0', 'Linux armv7l', 5, 'mobile'],
    ['Linux; Android 14; Tablet', 'Linux armv8l', 5, 'mobile'],
    ['iPhone; CPU iPhone OS', 'iPhone', 5, 'mobile'],
    ['iPad; CPU OS', 'iPad', 5, 'mobile'],
    ['Macintosh; Intel Mac OS X', 'MacIntel', 5, 'mobile'],
    ['Macintosh; Intel Mac OS X', 'MacIntel', 0, 'mac'],
    ['Windows NT 10.0; Win64; x64', 'Win32', 10, 'windows'],
    ['X11; Linux x86_64', 'Linux x86_64', 10, 'linux'],
  ])('%s %s (%i)', async (userAgent, platform, maxTouchPoints, expected) => {
    const { detectOS } = await import('../src/lib/release')
    expect(detectOS({ userAgent, platform, maxTouchPoints })).toBe(expected)
  })

  it.each([{ mobile: true }, { mobile: false, platform: 'Android' }])(
    '优先采用移动端提示 %o',
    async (userAgentData) => {
      const { detectOS } = await import('../src/lib/release')
      expect(
        detectOS({
          userAgent: 'X11; Linux x86_64',
          platform: 'Linux x86_64',
          maxTouchPoints: 0,
          userAgentData,
        }),
      ).toBe('mobile')
    },
  )

  it('移动端 Android 的官网公共属性与下载目标分开记录', async () => {
    vi.stubGlobal('navigator', {
      userAgent: 'Linux; Android 10; InMagicWin/0',
      platform: 'Linux armv7l',
    })
    const site = await import('../src/telemetry')
    await site.initializeSiteTelemetry('zh-CN')
    const config = sdk.init.mock.calls[0][1]
    expect(config.before_send({ event: 'site_view', properties: {} }).properties).toMatchObject({
      site_device: 'mobile',
      platform: 'Linux armv7l',
    })
  })
})
