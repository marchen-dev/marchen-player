import { afterEach, describe, expect, it, vi } from 'vitest'
import { VideoFramePresenter } from '../compat/video-frame-presenter'

const setup = (write: () => Promise<void> = async () => {}) => {
  const outputs: { timestamp: number; close: ReturnType<typeof vi.fn> }[] = []
  const tracks: { stop: ReturnType<typeof vi.fn> }[] = []
  const callbacks = new Map<number, VideoFrameRequestCallback>()
  let id = 0
  vi.stubGlobal(
    'VideoFrame',
    class {
      close = vi.fn()
      timestamp: number
      constructor(_frame: VideoFrame, init: VideoFrameInit) {
        this.timestamp = init.timestamp!
        outputs.push(this)
      }
    },
  )
  vi.stubGlobal('MediaStream', class {})
  vi.stubGlobal(
    'MediaStreamTrackGenerator',
    class {
      stop = vi.fn()
      writable = { getWriter: () => ({ write, abort: async () => {} }) }
      constructor() {
        tracks.push(this)
      }
    },
  )
  const video = {
    addEventListener: vi.fn((_type: string, fn: () => void) => queueMicrotask(fn)),
    removeEventListener: vi.fn(),
    muted: false,
    playsInline: false,
    paused: false,
    srcObject: null,
    play: vi.fn(async () => {}),
    pause: vi.fn(),
    requestVideoFrameCallback: (fn: VideoFrameRequestCallback) => {
      callbacks.set(++id, fn)
      return id
    },
    cancelVideoFrameCallback: (key: number) => callbacks.delete(key),
  }
  const frame = (timestamp = 0) => ({
    timestamp,
    colorSpace: { transfer: 'pq', primaries: 'bt2020' },
    close: vi.fn(),
  })
  const display = (timestamp = outputs.at(-1)!.timestamp) => {
    const pending = [...callbacks.values()]
    callbacks.clear()
    pending.forEach((fn) => fn(0, { mediaTime: timestamp / 1e6 } as VideoFrameCallbackMetadata))
  }
  return {
    presenter: new VideoFramePresenter(video as unknown as HTMLVideoElement, 100),
    video,
    frame,
    display,
    outputs,
    tracks,
  }
}
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})
describe('唯一 video 呈现器', () => {
  it('连续帧不反复请求播放，底层元素暂停后下一帧恢复播放', async () => {
    const s = setup()
    const submit = () => s.presenter.present(s.frame() as unknown as VideoFrame, () => true)
    const first = submit()
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(1), { interval: 1 })
    s.display()
    await first
    await submit()
    await submit()
    expect(s.video.play).toHaveBeenCalledOnce()
    s.video.paused = true
    await submit()
    expect(s.video.play).toHaveBeenCalledTimes(2)
    expect(s.presenter.submittedFrames).toBe(4)
    s.presenter.dispose()
  })
  it('写入不等于首帧显示，收到回调才就绪并关闭原帧与包装帧', async () => {
    const s = setup()
    const frame = s.frame()
    let done = false
    const pending = s.presenter
      .present(frame as unknown as VideoFrame, () => true)
      .then(() => {
        done = true
      })
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(1))
    expect(done).toBe(false)
    s.display()
    await pending
    expect(s.presenter.presentedFrames).toBe(1)
    expect(frame.close).toHaveBeenCalledTimes(1)
    expect(s.outputs[0].close).toHaveBeenCalledTimes(1)
    expect(s.video.pause).not.toHaveBeenCalled()
    s.presenter.dispose()
  })
  it('等待新流 loadstart 后才写首帧，挂载期间取消不会继续写入', async () => {
    const write = vi.fn(async () => {})
    const s = setup(write)
    s.video.addEventListener.mockImplementation(() => {})
    const frame = s.frame()
    const pending = expect(
      s.presenter.present(frame as unknown as VideoFrame, () => true),
    ).rejects.toThrow('取消')
    await Promise.resolve()
    expect(write).not.toHaveBeenCalled()
    s.presenter.dispose()
    await pending
    expect(frame.close).toHaveBeenCalledTimes(1)
    expect(s.video.removeEventListener).toHaveBeenCalled()
  })
  it('同源跳转保留轨道，只让目标帧的源时间或输出时间确认显示', async () => {
    const s = setup()
    const first = s.presenter.present(s.frame(9_000_000) as unknown as VideoFrame, () => true)
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(1), { interval: 1 })
    s.display()
    await first
    const original = s.video.srcObject
    s.presenter.resetQueue()
    expect(s.video.srcObject).toBe(original)
    let ready = false
    const next = s.presenter
      .present(s.frame(2_000_000) as unknown as VideoFrame, () => true, 0, true)
      .then(() => {
        ready = true
      })
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(2), { interval: 1 })
    s.display(9_000_000)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(ready).toBe(false)
    s.display(2_000_000)
    await next
    expect(s.video.srcObject).toBe(original)
    expect(s.tracks).toHaveLength(1)
    expect(s.tracks[0].stop).not.toHaveBeenCalled()
    s.presenter.disconnect()
    expect(s.video.srcObject).toBeNull()
    expect(s.tracks[0].stop).toHaveBeenCalledOnce()
  })

  it('连续跳转时等待旧写入释放，只提交最后一个目标', async () => {
    const gate = Promise.withResolvers<void>()
    const write = vi.fn(async () => {}).mockImplementationOnce(() => gate.promise)
    const s = setup(write)
    const submit = () =>
      s.presenter.present(s.frame() as unknown as VideoFrame, () => true, 0, true)
    const old = expect(submit()).rejects.toThrow('取消')
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce(), { interval: 1 })
    s.presenter.resetQueue()
    const skipped = expect(submit()).rejects.toThrow('取消')
    s.presenter.resetQueue()
    const latest = submit()
    await Promise.all([old, skipped])
    expect(write).toHaveBeenCalledOnce()
    expect(s.outputs[0].close).not.toHaveBeenCalled()
    gate.resolve()
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(1), { interval: 1 })
    expect(s.outputs[0].close).toHaveBeenCalledOnce()
    s.display()
    await latest
    expect(write).toHaveBeenCalledTimes(2)
    expect(s.tracks).toHaveLength(1)
    s.presenter.dispose()
  })

  it('复用轨道写入失败只重建一次，原始帧在重试结束后释放', async () => {
    const write = vi
      .fn(async () => {})
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('写入失败'))
    const s = setup(write)
    const first = s.presenter.present(s.frame() as unknown as VideoFrame, () => true)
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(1), { interval: 1 })
    s.display()
    await first
    s.presenter.resetQueue()
    const frame = s.frame()
    const next = s.presenter.present(frame as unknown as VideoFrame, () => true, 0, true)
    await vi.waitFor(() => expect(s.presenter.submittedFrames).toBe(2), { interval: 1 })
    expect(frame.close).not.toHaveBeenCalled()
    s.display()
    await next
    expect(frame.close).toHaveBeenCalledOnce()
    expect(s.tracks).toHaveLength(2)
    expect(s.tracks[0].stop).toHaveBeenCalledOnce()
    expect(write).toHaveBeenCalledTimes(3)
    s.presenter.dispose()
  })

  it('没有显示回调会有限超时', async () => {
    vi.useFakeTimers()
    const s = setup()
    const frame = s.frame()
    const failure = expect(
      s.presenter.present(frame as unknown as VideoFrame, () => true),
    ).rejects.toThrow('超时')
    await vi.advanceTimersByTimeAsync(101)
    await failure
    expect(frame.close).toHaveBeenCalledTimes(1)
    s.presenter.dispose()
  })
  it('失效立即取消挂起写入，新代次可继续且释放不重复', async () => {
    const s = setup(() => new Promise(() => {}))
    const frame = s.frame()
    const failure = expect(
      s.presenter.present(frame as unknown as VideoFrame, () => true),
    ).rejects.toThrow('取消')
    await vi.waitFor(() => expect(s.outputs).toHaveLength(1), { interval: 1 })
    s.presenter.disconnect()
    await failure
    expect(frame.close).toHaveBeenCalledTimes(1)
    expect(s.outputs[0].close).toHaveBeenCalledTimes(1)
    expect(s.tracks[0].stop).toHaveBeenCalledTimes(1)
    s.presenter.dispose()
    s.presenter.dispose()
    expect(s.tracks[0].stop).toHaveBeenCalledTimes(1)
  })
  it('背压拒绝额外在途帧，不丢失其所有权', async () => {
    const s = setup(() => new Promise(() => {}))
    const frame = s.frame()
    const extra = s.frame()
    const pending = expect(
      s.presenter.present(frame as unknown as VideoFrame, () => true),
    ).rejects.toThrow('取消')
    await expect(s.presenter.present(extra as unknown as VideoFrame, () => true)).rejects.toThrow(
      '队列已满',
    )
    expect(extra.close).toHaveBeenCalledTimes(1)
    s.presenter.dispose()
    await pending
  })
  it('迟到或已关闭帧不会建立新轨道', async () => {
    const s = setup()
    const frame = s.frame()
    await s.presenter.present(frame as unknown as VideoFrame, () => false)
    expect(frame.close).toHaveBeenCalledTimes(1)
    expect(s.tracks).toHaveLength(0)
    s.presenter.dispose()
  })
  it('播放拒绝时释放帧并传递错误', async () => {
    const s = setup()
    s.video.play.mockRejectedValue(new Error('播放被拒绝'))
    const frame = s.frame()
    await expect(s.presenter.present(frame as unknown as VideoFrame, () => true)).rejects.toThrow(
      '播放被拒绝',
    )
    expect(frame.close).toHaveBeenCalledTimes(1)
    s.presenter.dispose()
  })
})
