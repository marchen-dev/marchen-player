import type { CuePosition } from '../subtitles/matroska'
import { expect, it, vi } from 'vitest'
import { IndexedTextWindow } from '../subtitles/text-window'

const cue = (time: number, duration?: number) => ({ time, duration, cluster: 1, relative: time })
const read = async (_: number, p: CuePosition) => ({
  start: p.time,
  end: p.time + (p.duration ?? 1),
  text: String(p.time),
})

it('按块去重，跳转时保留索引记录的长事件，回跳只补缺口', async () => {
  const readTextCue = vi.fn(read)
  const window = new IndexedTextWindow({ readTextCue }, 1, [
    cue(1, 100),
    cue(3),
    cue(50),
    cue(50),
    cue(55),
  ])
  const { signal } = new AbortController()
  const first = await window.load(50, 5, signal)
  expect(first.map((c) => c.start)).toEqual([1, 50])
  expect(await window.load(50, 5, signal)).toEqual([])
  expect((await window.load(0, 10, signal)).map((c) => c.start)).toEqual([3])
  expect(readTextCue).toHaveBeenCalledTimes(3)
})

it('跳转取消前一轮，迟到数据不能污染已读集合', async () => {
  const slow = Promise.withResolvers<Awaited<ReturnType<typeof read>>>()
  const readTextCue = vi.fn(read).mockImplementationOnce(() => slow.promise)
  const window = new IndexedTextWindow({ readTextCue }, 1, [cue(2), cue(60)])
  const { signal } = new AbortController()
  const old = window.load(0, 5, signal)
  expect(await window.load(60, 5, signal)).toHaveLength(1)
  slow.resolve(await read(1, cue(2)))
  await expect(old).rejects.toMatchObject({ name: 'AbortError' })
  expect(await window.load(0, 5, signal)).toHaveLength(1)
})

it('缺少索引、过密窗口和已取消的任务不发起请求', async () => {
  const readTextCue = vi.fn(read)
  expect(() => new IndexedTextWindow({ readTextCue }, 1, [])).toThrow()
  const window = new IndexedTextWindow(
    { readTextCue },
    1,
    Array.from({ length: 257 }, (_, i) => ({ ...cue(1), relative: i })),
  )
  await expect(window.load(0, 5, new AbortController().signal)).rejects.toThrow()
  await expect(window.load(0, 5, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
  expect(readTextCue).not.toHaveBeenCalled()
})

it('部分区间读取失败后重试，不会丢掉先前成功的事件', async () => {
  const readTextCue = vi
    .fn(read)
    .mockImplementationOnce(read)
    .mockRejectedValueOnce(new Error('超时'))
  const window = new IndexedTextWindow({ readTextCue }, 1, [cue(1), cue(2), cue(3)])
  const { signal } = new AbortController()
  await expect(window.load(0, 5, signal)).rejects.toThrow('超时')
  expect((await window.load(0, 5, signal)).map((c) => c.start)).toEqual([1, 2, 3])
})
