import type { SubtitleCue } from '../../media/subtitles/matroska'
import type { EventSink } from '../subtitles/remote-text'
import { SubtitleError } from '@marchen-dev/shared/media'
import { describe, expect, it, vi } from 'vitest'
import { IndexedTextWindow } from '../../media/subtitles/text-window'
import { RemoteTextSession, toLibassEvent } from '../subtitles/remote-text'

const cue = { start: 1, end: 2.5, text: '7,3,Title,N,1,2,3,,{\\fs20}Hello, world' }
const styles = new Map([
  ['Default', 1],
  ['Title', 2],
])
const sink = () => ({
  createEvent: vi.fn(),
  getStyles: vi.fn<EventSink['getStyles']>((done) =>
    done([
      { _index: 1, Name: 'Default' },
      { _index: 2, Name: 'Title' },
    ]),
  ),
  setCurrentTime: vi.fn(),
})

describe('远程内封字幕', () => {
  it('映射样式、图层、时间、边距、逗号和行内字号', () => {
    expect(toLibassEvent(cue, 'S_TEXT/ASS', styles, 150)).toEqual({
      Start: 1000,
      Duration: 1500,
      ReadOrder: 7,
      Layer: 3,
      Style: 2,
      Name: 'N',
      MarginL: 1,
      MarginR: 2,
      MarginV: 3,
      Effect: '',
      Text: '{\\fs30}Hello, world',
    })
    expect(toLibassEvent(cue, 'S_TEXT/SSA', styles, 100)).toMatchObject({ Layer: 0, Style: 2 })
    expect(
      toLibassEvent({ ...cue, text: 'Hello, world' }, 'S_TEXT/UTF8', styles, 100),
    ).toMatchObject({ Style: 1, Text: 'Hello, world' })
  })
  it('初始窗口与预读分批追加，暂停不反复读取，字号变化重用原始事件', async () => {
    const load = vi.fn().mockResolvedValueOnce([cue]).mockResolvedValue([])
    const session = new RemoteTextSession({ load }, 'S_TEXT/ASS')
    const output = sink()
    const fail = vi.fn()
    session.bind(output, 100, fail)
    session.sync(1, false)
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(output.createEvent).toHaveBeenCalledTimes(1)
    session.sync(1, false)
    session.bind(output, 150, fail)
    expect(output.createEvent).toHaveBeenLastCalledWith(
      expect.objectContaining({ Text: '{\\fs30}Hello, world' }),
    )
    expect(load).toHaveBeenCalledTimes(2)
    expect(fail).not.toHaveBeenCalled()
    session.close()
  })
  it('拖动和关闭停止请求，关闭后忽略迟到的批次', async () => {
    const late = Promise.withResolvers<SubtitleCue[]>()
    const load = vi.fn().mockImplementation(() => late.promise)
    const session = new RemoteTextSession({ load }, 'S_TEXT/ASS')
    const output = sink()
    const fail = vi.fn()
    session.bind(output, 100, fail)
    session.sync(1, false)
    session.sync(70, true)
    expect(load.mock.calls[0][2].aborted).toBe(true)
    session.sync(70, false)
    session.close()
    expect(load.mock.calls[1][2].aborted).toBe(true)
    late.resolve([cue])
    await late.promise
    expect(output.createEvent).not.toHaveBeenCalled()
    expect(fail).not.toHaveBeenCalled()
  })
})

it('后台预读失败保留事件，向后跳转恢复读取，不销毁 libass', async () => {
  const error = new Error('断网')
  const load = vi
    .fn()
    .mockResolvedValueOnce([cue])
    .mockRejectedValueOnce(error)
    .mockResolvedValueOnce([{ ...cue, start: 62, end: 63 }])
    .mockResolvedValue([])
  const session = new RemoteTextSession({ load }, 'S_TEXT/ASS')
  const status = vi.fn()
  session.onReadStatus = status
  const fail = vi.fn()
  const output = sink()
  session.bind(output, 100, fail)
  session.sync(1, false)
  await vi.waitFor(() => expect(status).toHaveBeenCalledWith(error))
  for (let i = 0; i < 50; i++) session.sync(1, false)
  expect(load).toHaveBeenCalledTimes(2)
  session.bind(output, 150, fail)
  expect(output.createEvent).toHaveBeenLastCalledWith(expect.objectContaining({ Start: 1000 }))
  session.sync(62, false)
  await vi.waitFor(() => expect(status).toHaveBeenLastCalledWith(null))
  expect(output.createEvent).toHaveBeenLastCalledWith(expect.objectContaining({ Start: 62000 }))
  expect(fail).not.toHaveBeenCalled()
  session.close()
})

it('第 18 秒预读失败时保留同批事件，恢复后只补缺口，不等下一窗口', async () => {
  vi.useFakeTimers()
  const times = [1, 6, 10, 15, 18, 21]
  const positions = times.map((time) => ({ time, cluster: 1, relative: time, duration: 1 }))
  const reads: number[] = []
  const error = new SubtitleError('read_failed', '远程字幕读取失败')
  const window = new IndexedTextWindow(
    {
      async readTextCue(_, { time }) {
        reads.push(time)
        if (time === 18 && reads.filter((t) => t === 18).length === 1) throw error
        return { start: time, end: time + 1, text: String(time) }
      },
    },
    1,
    positions,
  )
  const session = new RemoteTextSession(window, 'S_TEXT/UTF8')
  const output = sink()
  const status = vi.fn()
  session.onReadStatus = status
  session.bind(output, 100, vi.fn())
  const starts = () => output.createEvent.mock.calls.map(([event]) => event.Start / 1000)
  try {
    session.sync(0, false)
    await vi.advanceTimersByTimeAsync(0)
    expect(status).toHaveBeenCalledWith(error)
    expect(starts()).toEqual([1, 6, 10, 15])
    await vi.advanceTimersByTimeAsync(2000)
    for (const time of times) session.sync(time, false)
    await vi.advanceTimersByTimeAsync(0)
    expect(starts()).toEqual(times)
    expect(session.stats).toMatchObject({
      firstCueAt: expect.any(Number),
      cue_count: 6,
      window_retries: 1,
      interruptions: 1,
      recoveries: 1,
    })
    expect(reads).toEqual([1, 6, 10, 15, 18, 18, 21])
    expect(status).toHaveBeenLastCalledWith(null)
  } finally {
    session.close()
    vi.useRealTimers()
  }
})

it('持续断网只退避两次，暂停不循环，播放推进后能继续加载', async () => {
  vi.useFakeTimers()
  const load = vi.fn().mockRejectedValue(new SubtitleError('read_failed', '断网'))
  const session = new RemoteTextSession({ load }, 'S_TEXT/ASS')
  const status = vi.fn()
  session.onReadStatus = status
  session.bind(sink(), 100, vi.fn())
  try {
    session.sync(0, false)
    await vi.advanceTimersByTimeAsync(499)
    expect(load).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1500)
    expect(load).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(10000)
    session.sync(0, false)
    expect(load).toHaveBeenCalledTimes(3)
    expect(status).toHaveBeenCalledTimes(1)
    load.mockResolvedValue([])
    session.sync(5, false)
    await vi.advanceTimersByTimeAsync(0)
    expect(status).toHaveBeenLastCalledWith(null)
  } finally {
    session.close()
    vi.useRealTimers()
  }
})

it('退避期间跳转或关闭立即撤销定时器', async () => {
  vi.useFakeTimers()
  const load = vi.fn().mockRejectedValue(new Error('断网'))
  const session = new RemoteTextSession({ load }, 'S_TEXT/ASS')
  session.bind(sink(), 100, vi.fn())
  try {
    session.sync(0, false)
    await vi.advanceTimersByTimeAsync(0)
    session.sync(60, true)
    expect(vi.getTimerCount()).toBe(0)
    session.sync(60, false)
    await vi.advanceTimersByTimeAsync(0)
    expect(load).toHaveBeenCalledTimes(2)
    session.close()
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(5000)
    expect(load).toHaveBeenCalledTimes(2)
  } finally {
    session.close()
    vi.useRealTimers()
  }
})

it('远程内嵌 UTF8 字幕在字号缩放后保留顶部定位', () => {
  const event = toLibassEvent({ ...cue, text: '{\\an8}标题,副标题' }, 'S_TEXT/UTF8', styles, 150)
  expect(event.Text).toBe('{\\an8}标题,副标题')
})
