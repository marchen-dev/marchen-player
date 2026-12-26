import type { PlaybackResource } from '../platform/media-resource'
import { UnsupportedInputFormatError } from 'mediabunny'
import { expect, it, vi } from 'vitest'
import { canFallbackToCompat, choosePlaybackEngine } from '../engine-policy'
import { probePlaybackTracks, readFormatDiagnostics } from '../format-probe'

function fixture(size = 100) {
  const release = vi.fn()
  const read = vi.fn(async (_start: number, end: number) =>
    Uint8Array.from({ length: end }, (_, i) => i),
  )
  const describe = vi.fn(async () => ({ tracks: [{ id: 4 }] }))
  const resource = {
    acquire: () => ({ source: { size, read }, release }),
    metadata: { describe },
    input: { getPrimaryAudioTrack: async () => ({ id: 4 }) },
  } as unknown as PlaybackResource
  return { resource, describe, read, release }
}

it('正常格式保留音轨，读取错误原样抛出', async () => {
  const { resource, describe, read } = fixture()
  expect(await probePlaybackTracks(resource)).toEqual({ tracks: [{ id: 4 }], primaryAudioId: 4 })
  const error = new Error('读取失败')
  describe.mockRejectedValueOnce(error)
  await expect(probePlaybackTracks(resource)).rejects.toBe(error)
  expect(read).not.toHaveBeenCalled()
})

it('无法识别格式时不重复探测或自动回退兼容内核', async () => {
  const { resource, describe } = fixture()
  const error = new UnsupportedInputFormatError()
  describe.mockRejectedValueOnce(error)
  const probe = await probePlaybackTracks(resource)
  expect(probe.formatError).toBe(error)
  expect(probe.tracks).toEqual([])
  const canUseCompat = !probe.formatError
  expect(await choosePlaybackEngine('auto', resource, () => '', undefined, canUseCompat)).toBe(
    'native',
  )
  expect(canFallbackToCompat('auto', 'native', false, { code: 'decode' }, canUseCompat)).toBe(false)
  expect(describe).toHaveBeenCalledOnce()
})

it.each([0, 3, 32, 100])('诊断只读取前 32 字节，文件大小 %i', async (size) => {
  const { resource, read, release } = fixture(size)
  const result = await readFormatDiagnostics(resource, 'a.b.MKV')
  expect(result).toEqual({
    extension: 'mkv',
    size_bytes: size,
    header_hex: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'.slice(
      0,
      size * 2,
    ),
  })
  if (size) expect(read).toHaveBeenCalledWith(0, Math.min(size, 32), expect.any(AbortSignal))
  else expect(read).not.toHaveBeenCalled()
  expect(release).toHaveBeenCalledOnce()
})

it('诊断短读或取消仍保留文件大小并释放租约', async () => {
  const { resource, read, release } = fixture()
  read.mockRejectedValueOnce(new DOMException('取消', 'AbortError'))
  expect(await readFormatDiagnostics(resource, 'video')).toEqual({
    extension: undefined,
    size_bytes: 100,
    header_hex: null,
  })
  expect(release).toHaveBeenCalledOnce()
})
