import type { DesktopUpdateState } from '@marchen-dev/shared/types/update'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const capture = vi.hoisted(() => vi.fn())
vi.mock('../client', () => ({ telemetry: { capture } }))

const storage = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
})

const state = (outcome: DesktopUpdateState['outcome']): DesktopUpdateState => ({
  revision: 1,
  platform: 'windows',
  phase: 'idle',
  outcome,
})

describe('桌面更新埋点', () => {
  beforeEach(() => {
    vi.resetModules()
    capture.mockClear()
    storage.clear()
  })

  it('按编号去重上报检查与下载结果', async () => {
    const { observeDesktopUpdate } = await import('../updates')
    const checked = state({
      id: 10,
      kind: 'check',
      source: 'mirror',
      fellBack: false,
      trigger: 'startup',
      result: 'available',
      durationMs: 800,
      targetVersion: '1.1.14',
    })
    observeDesktopUpdate(checked)
    observeDesktopUpdate(checked)
    expect(capture).toHaveBeenCalledTimes(1)
    expect(capture).toHaveBeenCalledWith('desktop_update_checked', {
      source: 'mirror',
      fell_back: false,
      trigger: 'startup',
      result: 'available',
      duration_ms: 800,
      target_version: '1.1.14',
      error_code: undefined,
    })

    observeDesktopUpdate(
      state({
        id: 11,
        kind: 'download',
        source: 'github',
        fellBack: true,
        result: 'success',
        durationMs: 30_000,
        targetVersion: '1.1.14',
        mode: 'differential',
        downloadedBytes: 41_000_000,
        fileSize: 173_000_000,
      }),
    )
    expect(capture).toHaveBeenLastCalledWith(
      'desktop_update_downloaded',
      expect.objectContaining({
        source: 'github',
        fell_back: true,
        mode: 'differential',
        downloaded_bytes: 41_000_000,
      }),
    )
  })

  it('页面重新加载后不重复上报同一条结果', async () => {
    const outcome = state({
      id: 20,
      kind: 'check',
      source: 'mirror',
      fellBack: false,
      trigger: 'manual',
      result: 'up_to_date',
      durationMs: 300,
    })
    ;(await import('../updates')).observeDesktopUpdate(outcome)
    vi.resetModules()
    ;(await import('../updates')).observeDesktopUpdate(outcome)
    expect(capture).toHaveBeenCalledTimes(1)
  })
})
