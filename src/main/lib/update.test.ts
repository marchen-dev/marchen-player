import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  events: new Map<string, (...args: unknown[]) => void>(),
  appEvents: new Map<string, (...args: unknown[]) => void>(),
  version: vi.fn(() => '1.0.0'),
  feed: vi.fn(),
  check: vi.fn(),
  download: vi.fn(),
  install: vi.fn(),
  send: vi.fn(),
  prepare: vi.fn(),
  quit: vi.fn(),
  dialog: vi.fn(),
  initialize: vi.fn(),
  resume: vi.fn(),
  playing: vi.fn(),
  window: { isDestroyed: (): boolean => false },
}))
vi.mock('electron', () => ({
  app: {
    isPackaged: true,
    getVersion: mocks.version,
    on: (name: string, callback: (...args: unknown[]) => void) =>
      mocks.appEvents.set(name, callback),
    quit: mocks.quit,
  },
  dialog: { showMessageBox: mocks.dialog },
  shell: { openExternal: vi.fn() },
}))
vi.mock('electron-updater', () => ({
  default: {
    autoUpdater: {
      on: (name: string, callback: (...args: unknown[]) => void) =>
        mocks.events.set(name, callback),
      setFeedURL: mocks.feed,
      checkForUpdates: mocks.check,
      downloadUpdate: mocks.download,
      quitAndInstall: mocks.install,
    },
  },
}))
// 主进程的界面语言在测试里固定为简体中文：真实模块要读系统语言与本机的语言镜像，
// 这里的 electron 替身没有这些；断言里的文字也是简体中文
vi.mock('./i18n', async () => {
  const { createI18n } = await import('@marchen-dev/i18n')
  const i18n = createI18n({ language: 'zh-CN', namespaces: ['main', 'common', 'errors'] })
  return {
    t: i18n.t,
    describeMainError: (error: unknown) => (error instanceof Error ? error.message : String(error)),
    onMainLanguageChanged: () => () => {},
  }
})
vi.mock('electron-log', () => ({ default: { error: vi.fn(), warn: vi.fn() } }))
vi.mock('@main/lib/diagnostic-log', () => ({ writeLog: vi.fn() }))
vi.mock('@main/windows/main', () => ({ getMainWindow: () => mocks.window }))
vi.mock('@main/windows/setting', () => ({
  getRendererHandlers: () => ({
    desktopUpdate: { send: mocks.send },
    prepareUpdate: { send: mocks.prepare },
  }),
}))
vi.mock('./utils', () => ({ parseReleaseNotes: (value: string) => value }))
vi.mock('@marchen-dev/sparkle-updater', () => ({
  loadSparkleBridge: () => ({
    available: true,
    bridge: {
      initialize: mocks.initialize,
      resumeInstall: mocks.resume,
      setPlaying: mocks.playing,
    },
  }),
}))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  mocks.version.mockReturnValue('1.0.0')
  mocks.events.clear()
  mocks.appEvents.clear()
  vi.useFakeTimers()
  mocks.dialog.mockResolvedValue({ response: 0 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('桌面更新服务', () => {
  it.each([
    { before: true, after: true, exitCode: 0, ready: true, installs: 1 },
    { before: false, after: true, exitCode: 0, ready: true, installs: 1 },
    { before: true, after: false, exitCode: 0, ready: true, installs: 0 },
    { before: true, after: true, exitCode: 1, ready: true, installs: 0 },
    { before: true, after: true, exitCode: 0, ready: false, installs: 0 },
  ])(
    'windows 退出安装按最终偏好和就绪状态决定，不重启 %j',
    async ({ before, after, exitCode, ready, installs }) => {
      vi.stubGlobal('process', { ...process, platform: 'win32' })
      const service = await import('./update')
      await service.autoUpdateInit()
      service.setInstallOnQuit(before)
      if (ready) mocks.events.get('update-downloaded')!()
      service.setInstallOnQuit(after)
      expect(mocks.install).not.toHaveBeenCalled()
      mocks.appEvents.get('quit')!({}, exitCode)
      expect(mocks.install).toHaveBeenCalledTimes(installs)
      if (installs) expect(mocks.install).toHaveBeenCalledWith(true, false)
    },
  )

  it('windows 合并检查、后台下载，用户确认且保存成功后才静默安装并重启', async () => {
    vi.stubGlobal('process', { ...process, platform: 'win32' })
    const service = await import('./update')
    await service.autoUpdateInit()
    let finish!: () => void
    mocks.check.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    const a = service.checkForDesktopUpdates()
    const b = service.checkForDesktopUpdates()
    expect(mocks.check).toHaveBeenCalledTimes(1)
    let finishDownload!: () => void
    mocks.download.mockReturnValue(
      new Promise<void>((resolve) => {
        finishDownload = resolve
      }),
    )
    const states: string[] = []
    mocks.send.mockImplementation((next: { phase: string }) => states.push(next.phase))
    mocks.events.get('update-available')!({ version: '0.2.0', releaseNotes: '更新说明' })
    // 先公布新版本，紧接着自动开始下载，不等用户点击
    expect(states).toEqual(['available', 'downloading'])
    expect(service.getUpdateState()).toMatchObject({
      phase: 'downloading',
      version: '0.2.0',
      notes: '更新说明',
    })
    expect(mocks.download).toHaveBeenCalledTimes(1)
    finish()
    await Promise.all([a, b])
    // 下载进行中再手动触发不会重复下载
    await service.downloadDesktopUpdate()
    expect(mocks.download).toHaveBeenCalledTimes(1)
    mocks.events.get('download-progress')!({
      percent: 40,
      transferred: 40,
      total: 100,
      bytesPerSecond: 20,
    })
    expect(service.getUpdateState()).toMatchObject({
      phase: 'downloading',
      percent: 40,
      transferred: 40,
      total: 100,
      bytesPerSecond: 20,
    })
    mocks.events.get('download-progress')!({ percent: 100 })
    expect(service.getUpdateState().phase).toBe('preparing')
    mocks.events.get('update-downloaded')!()
    finishDownload()
    await vi.waitFor(() => expect(service.getUpdateState().phase).toBe('ready'))
    // 下载完成不会自动安装
    expect(mocks.install).not.toHaveBeenCalled()
    service.setInstallOnQuit(true)
    const installing = service.installDesktopUpdate()
    expect(mocks.install).not.toHaveBeenCalled()
    service.acknowledgeUpdateSave(mocks.prepare.mock.calls[0][0], true)
    await installing
    mocks.appEvents.get('quit')!({}, 0)
    expect(mocks.install).toHaveBeenCalledTimes(1)
    expect(mocks.install).toHaveBeenCalledWith(true, true)
    const { default: updater } = await import('electron-updater')
    expect(updater.autoUpdater.autoInstallOnAppQuit).toBe(false)
    expect(updater.autoUpdater.autoDownload).toBe(false)
  })
  it('windows 自动下载失败可手动重试，不把点击安装写成已更新', async () => {
    vi.stubGlobal('process', { ...process, platform: 'win32' })
    const service = await import('./update')
    await service.autoUpdateInit()
    // 镜像下载失败 → 换 GitHub 重新检查并下载 → 仍失败才报错
    mocks.check.mockImplementation(async () =>
      mocks.events.get('update-available')!({ version: '0.2.0' }),
    )
    mocks.download
      .mockRejectedValueOnce(new Error('断网'))
      .mockRejectedValueOnce(new Error('断网'))
      .mockResolvedValueOnce([])
    mocks.events.get('update-available')!({ version: '0.2.0' })
    await vi.waitFor(() =>
      expect(service.getUpdateState()).toMatchObject({ phase: 'error', error: '断网' }),
    )
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: expect.stringContaining('raw.githubusercontent.com') }),
    )
    await service.downloadDesktopUpdate()
    expect(mocks.download).toHaveBeenCalledTimes(3)
    expect(mocks.install).not.toHaveBeenCalled()
  })
  it('先用 R2 镜像，检查失败时换 GitHub 再查一次，结果记录最终来源', async () => {
    vi.stubGlobal('process', { ...process, platform: 'win32' })
    const service = await import('./update')
    await service.autoUpdateInit()
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        url: expect.stringContaining('assets.suemor.cc/marchen/updates/'),
      }),
    )
    mocks.check
      .mockRejectedValueOnce(new Error('net::ERR_CONNECTION_TIMED_OUT'))
      .mockImplementationOnce(async () => mocks.events.get('update-not-available')!())
    await service.checkForDesktopUpdates()
    expect(mocks.check).toHaveBeenCalledTimes(2)
    expect(mocks.feed).toHaveBeenLastCalledWith(
      expect.objectContaining({ url: expect.stringContaining('raw.githubusercontent.com') }),
    )
    expect(service.getUpdateState()).toMatchObject({
      phase: 'upToDate',
      outcome: { kind: 'check', result: 'up_to_date', source: 'github', fellBack: true },
    })
    // 一次运行只回退一次：GitHub 也失败时直接报错，不再来回切换
    mocks.check.mockRejectedValueOnce(new Error('断网'))
    await service.checkForDesktopUpdates()
    expect(mocks.check).toHaveBeenCalledTimes(3)
    expect(service.getUpdateState().phase).toBe('error')
  })
  it('检查与下载的结果随状态推给页面，用于埋点', async () => {
    vi.stubGlobal('process', { ...process, platform: 'win32' })
    const service = await import('./update')
    await service.autoUpdateInit()
    const { default: updater } = await import('electron-updater')
    mocks.check.mockResolvedValue(undefined)
    let finishDownload!: () => void
    mocks.download.mockReturnValue(
      new Promise<void>((resolve) => {
        finishDownload = resolve
      }),
    )
    const check = service.checkForDesktopUpdates()
    mocks.events.get('update-available')!({
      version: '0.2.0',
      releaseNotes: '',
      files: [{ size: 1000 }],
    })
    expect(service.getUpdateState().outcome).toMatchObject({
      kind: 'check',
      trigger: 'manual',
      result: 'available',
      targetVersion: '0.2.0',
    })
    await check
    // 模拟 electron-updater 的日志：尝试差分，随后因下载服务器不支持多段范围退回完整下载
    const log = updater.autoUpdater.logger as unknown as {
      info: (...args: unknown[]) => void
      error: (...args: unknown[]) => void
    }
    log.info('Download block maps (old: "a", new: b)')
    log.error('Cannot download differentially, fallback to full download: HttpError: 501')
    mocks.events.get('download-progress')!({ percent: 100, transferred: 1000, total: 1000 })
    mocks.events.get('update-downloaded')!()
    finishDownload()
    expect(service.getUpdateState().outcome).toMatchObject({
      kind: 'download',
      result: 'success',
      targetVersion: '0.2.0',
      mode: 'full',
      fallbackReason: 'range_unsupported',
      downloadedBytes: 1000,
      fileSize: 1000,
    })
  })

  it('linux AppImage 使用 Linux 渠道源，保存成功后应用内安装', async () => {
    vi.stubGlobal('process', {
      ...process,
      platform: 'linux',
      env: { ...process.env, APPIMAGE: '/opt/Marchen.AppImage' },
    })
    mocks.version.mockReturnValue('1.0.0-alpha.0')
    const service = await import('./update')
    await service.autoUpdateInit()
    expect(mocks.appEvents.has('quit')).toBe(false)
    expect(service.getUpdateState().platform).toBe('linux')
    expect(mocks.feed).toHaveBeenCalledWith({
      provider: 'generic',
      url: expect.stringContaining('/linux/alpha/'),
      useMultipleRangeRequest: false,
    })
    mocks.download.mockResolvedValueOnce([])
    mocks.events.get('update-available')!({ version: '1.0.0-alpha.1' })
    expect(mocks.download).toHaveBeenCalledTimes(1)
    mocks.events.get('update-downloaded')!()
    const installing = service.installDesktopUpdate()
    expect(mocks.install).not.toHaveBeenCalled()
    service.acknowledgeUpdateSave(mocks.prepare.mock.calls[0][0], true)
    await installing
    expect(mocks.install).toHaveBeenCalledTimes(1)
    expect(mocks.install).toHaveBeenCalledWith()
  })
  it('linux deb 只检查新版本，不在应用内下载或安装', async () => {
    const env = { ...process.env }
    delete env.APPIMAGE
    vi.stubGlobal('process', { ...process, platform: 'linux', env })
    const service = await import('./update')
    await service.autoUpdateInit()
    expect(service.getUpdateState().platform).toBe('linux-manual')
    mocks.check.mockResolvedValueOnce(null)
    await service.checkForDesktopUpdates()
    expect(mocks.check).toHaveBeenCalledTimes(1)
    mocks.events.get('update-available')!({ version: '1.1.0' })
    expect(service.getUpdateState()).toMatchObject({ phase: 'available', version: '1.1.0' })
    await service.downloadDesktopUpdate()
    await service.installDesktopUpdate()
    expect(mocks.download).not.toHaveBeenCalled()
    expect(mocks.install).not.toHaveBeenCalled()
    const { shell } = await import('electron')
    await service.openUpdateDownloadPage()
    expect(shell.openExternal).toHaveBeenCalledWith(expect.stringMatching(/\/tag\/v1\.1\.0$/))
  })
  it.each([
    ['linux', 'upToDate'],
    ['win32', 'error'],
  ])('%s 渠道缺少更新元数据时表现为 %s', async (platform, phase) => {
    vi.stubGlobal('process', {
      ...process,
      platform,
      env: { ...process.env, APPIMAGE: '/opt/Marchen.AppImage' },
    })
    const service = await import('./update')
    await service.autoUpdateInit()
    // 镜像与 GitHub 都找不到渠道文件：镜像上可能只是同步遗漏，先回退 GitHub 确认
    const missing = () =>
      Object.assign(new Error('Cannot find channel'), {
        code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND',
      })
    mocks.check.mockRejectedValueOnce(missing()).mockRejectedValueOnce(missing())
    await service.checkForDesktopUpdates()
    expect(mocks.check).toHaveBeenCalledTimes(2)
    expect(service.getUpdateState().phase).toBe(phase)
  })
  it('mac 原生安装请求在保存失败后保持运行，显式重试保存再恢复', async () => {
    vi.stubGlobal('process', {
      ...process,
      platform: 'darwin',
      arch: 'arm64',
      resourcesPath: '/test',
    })
    const service = await import('./update')
    await service.autoUpdateInit()
    mocks.dialog.mockResolvedValueOnce({ response: 1 })
    mocks.initialize.mock.calls[0][0]('prepare-install')
    service.acknowledgeUpdateSave(mocks.prepare.mock.calls[0][0], false, '写入失败')
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.resume).not.toHaveBeenCalled()
    expect(mocks.prepare).toHaveBeenCalledTimes(2)
    service.acknowledgeUpdateSave(mocks.prepare.mock.calls[1][0], true)
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.resume).toHaveBeenCalledTimes(1)
  })
  it('mac 已关闭窗口时允许退出，不等待不存在的 renderer', async () => {
    vi.stubGlobal('process', {
      ...process,
      platform: 'darwin',
      arch: 'arm64',
      resourcesPath: '/test',
    })
    vi.spyOn(mocks.window, 'isDestroyed').mockReturnValue(true)
    const service = await import('./update')
    await service.autoUpdateInit()
    const preventDefault = vi.fn()
    mocks.appEvents.get('before-quit')!({ preventDefault })
    await vi.advanceTimersByTimeAsync(0)
    expect(mocks.prepare).not.toHaveBeenCalled()
    expect(mocks.quit).toHaveBeenCalledTimes(1)
  })
  it('mac 关闭主窗口前等待保存，无活动媒体回执后才销毁', async () => {
    vi.stubGlobal('process', {
      ...process,
      platform: 'darwin',
      arch: 'arm64',
      resourcesPath: '/test',
    })
    const service = await import('./update')
    await service.autoUpdateInit()
    let onClose!: (event: { preventDefault: () => void }) => void
    const close = vi.fn()
    Object.assign(mocks.window, {
      on: (_: string, callback: typeof onClose) => {
        onClose = callback
      },
      close,
    })
    mocks.appEvents.get('browser-window-created')!(null, mocks.window)
    onClose({ preventDefault: vi.fn() })
    expect(close).not.toHaveBeenCalled()
    service.acknowledgeUpdateSave(mocks.prepare.mock.calls[0][0], true)
    await vi.advanceTimersByTimeAsync(0)
    expect(close).toHaveBeenCalledTimes(1)
    expect(mocks.playing).toHaveBeenCalledWith(false)
  })
  it.each(['1.0.0', '1.0.0-beta.0', '1.0.0-alpha.0'])(
    'windows %s 使用对应固定源且禁止降级',
    async (version) => {
      vi.stubGlobal('process', { ...process, platform: 'win32' })
      mocks.version.mockReturnValue(version)
      const service = await import('./update')
      await service.autoUpdateInit()
      const channel = version.includes('alpha')
        ? 'alpha'
        : version.includes('beta')
          ? 'beta'
          : 'stable'
      expect(mocks.feed).toHaveBeenCalledWith({
        provider: 'generic',
        url: expect.stringContaining(`/windows/${channel}/`),
        // GitHub Release 不支持一次请求多个范围，必须关掉，否则差分下载每次都退回完整下载
        useMultipleRangeRequest: false,
      })
      const { default: updater } = await import('electron-updater')
      expect(updater.autoUpdater.allowDowngrade).toBe(false)
      expect(updater.autoUpdater.allowPrerelease).toBe(channel !== 'stable')
      expect(updater.autoUpdater.channel).toBe(channel === 'stable' ? 'latest' : channel)
    },
  )
  it('windows 未知版本不回落到默认更新源', async () => {
    vi.stubGlobal('process', { ...process, platform: 'win32' })
    mocks.version.mockReturnValue('1.0.0-rc.0')
    const service = await import('./update')
    await service.autoUpdateInit()
    await service.checkForDesktopUpdates()
    expect(service.getUpdateState().phase).toBe('error')
    expect(mocks.feed).not.toHaveBeenCalled()
    expect(mocks.check).not.toHaveBeenCalled()
  })
})
