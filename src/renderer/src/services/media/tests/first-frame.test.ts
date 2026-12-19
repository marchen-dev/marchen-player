import type { CompatReply } from '../compat/protocol'
import { expect, it, vi } from 'vitest'
import { firstFramePair } from '../compat/first-frame'

function makeVideo() {
  const close = vi.fn()
  const reply: CompatReply = {
    id: 1,
    generation: 1,
    type: 'video',
    frame: { close } as unknown as VideoFrame,
    timestamp: 1,
    duration: 1 / 24,
    rotation: 0,
  }
  return { reply, close }
}

it('音频失败时释放已到达的首帧', async () => {
  const { reply, close } = makeVideo()
  const error = new Error('音轨解码失败')
  await expect(firstFramePair(Promise.resolve(reply), Promise.reject(error))).rejects.toBe(error)
  expect(close).toHaveBeenCalledOnce()
})

it('音频先失败时不等待视频，迟到帧也会被关闭', async () => {
  const { reply, close } = makeVideo()
  const video = Promise.withResolvers<CompatReply>()
  const error = new Error('音轨解码失败')
  await expect(firstFramePair(video.promise, Promise.reject(error))).rejects.toBe(error)
  expect(close).not.toHaveBeenCalled()
  video.resolve(reply)
  await video.promise
  expect(close).toHaveBeenCalledOnce()
})

it('正常返回后帧由呈现器接管', async () => {
  const { reply, close } = makeVideo()
  expect((await firstFramePair(Promise.resolve(reply)))[0]).toBe(reply)
  expect(close).not.toHaveBeenCalled()
})
