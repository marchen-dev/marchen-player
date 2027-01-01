import type { PlaybackResource } from '@renderer/services/player-runtime/platform/media-resource'
import { expect, it, vi } from 'vitest'
import { toMediaInput } from '../platform/sdk-source'

const setup = () => {
  const close = vi.fn()
  const release = vi.fn()
  const read = vi.fn(async () => new Uint8Array([1, 2]))
  const resource = {
    url: 'marchen://media/opaque',
    close,
    acquire: vi.fn(() => ({ source: { read }, release })),
  } as unknown as PlaybackResource
  return { resource, read, close, release }
}
it.each([true, false])('远程播放和预览只使用授权读取接口，原生 URL 开关 %s', async (native) => {
  const { resource, read, close, release } = setup()
  const input = toMediaInput(
    {
      kind: 'remote-url',
      url: 'https://example.org/movie.mkv?ticket=private',
      name: 'movie.mkv',
      size: 32,
      hash: 'fixture',
    },
    resource,
    native,
  )
  if (typeof input === 'string' || input instanceof Blob) throw new Error('expected byte source')
  expect(input.remote).toBe(true)
  expect(input.managedBuffer).toBe(true)
  expect(input.maxReadSize).toBeUndefined()
  expect(input.nativeUrl).toBe(native ? resource.url : undefined)
  expect(JSON.stringify(input)).not.toContain('ticket')
  const signal = new AbortController().signal
  await input.read(1, 3, signal)
  expect(read).toHaveBeenCalledWith(1, 3, signal)
  input.release?.()
  input.release?.()
  expect(release).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
})
it('web 文件直接交给 SDK，不保留额外的临时 URL', () => {
  const { resource, close } = setup()
  const file = new File(['x'], 'a.mp4')
  expect(
    toMediaInput(
      { kind: 'web-file', name: file.name, file, size: file.size, hash: 'fixture' },
      resource,
    ),
  ).toBe(file)
  expect(close).toHaveBeenCalledOnce()
  expect(resource.acquire).not.toHaveBeenCalled()
})
