import { describe, expect, it } from 'vitest'
import {
  differentialFallbackReason,
  UpdateDownloadTracker,
  updateErrorCode,
} from './update-telemetry'

describe('更新埋点辅助', () => {
  it('从错误里取稳定错误码', () => {
    expect(
      updateErrorCode(
        Object.assign(new Error('x'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }),
      ),
    ).toBe('ERR_UPDATER_CHANNEL_FILE_NOT_FOUND')
    expect(updateErrorCode(new Error('net::ERR_CONNECTION_TIMED_OUT'))).toBe(
      'ERR_CONNECTION_TIMED_OUT',
    )
    expect(updateErrorCode(new Error('HttpError: 404 Not Found'))).toBe('http_404')
    expect(updateErrorCode(new Error('sha512 checksum mismatch, expected x'))).toBe(
      'checksum_mismatch',
    )
    expect(updateErrorCode('boom')).toBe('unknown')
  })

  it('识别差分下载退回完整下载的原因', () => {
    expect(differentialFallbackReason('HttpError: 501 Unsupported client range')).toBe(
      'range_unsupported',
    )
    expect(differentialFallbackReason("ENOENT: no such file, open 'installer.exe'")).toBe(
      'old_installer_missing',
    )
    expect(differentialFallbackReason('Cannot download "x.blockmap", status 404')).toBe(
      'blockmap_missing',
    )
    expect(differentialFallbackReason('something else')).toBe('other')
  })

  it('从 electron-updater 日志判断下载方式', () => {
    const differential = new UpdateDownloadTracker()
    differential.observeLog('info', ['Download block maps (old: "a", new: b)'])
    differential.observeProgress(41_000_000)
    expect(differential.mode).toBe('differential')
    expect(differential.transferred).toBe(41_000_000)

    const fallback = new UpdateDownloadTracker()
    fallback.observeLog('info', ['Download block maps (old: "a", new: b)'])
    fallback.observeLog('error', [
      'Cannot download differentially, fallback to full download: Error: HttpError: 501 Unsupported client range',
    ])
    expect(fallback.mode).toBe('full')
    expect(fallback.fallbackReason).toBe('range_unsupported')

    // 没有尝试差分（例如 Linux AppImage 以外的首次安装）按完整下载算
    expect(new UpdateDownloadTracker().mode).toBe('full')
  })
})
