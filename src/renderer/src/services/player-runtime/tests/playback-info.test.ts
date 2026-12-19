import { describe, expect, it } from 'vitest'
import { createPerformanceRows, createPlaybackInfoRows } from '../playback-info'

describe('播放信息', () => {
  it.each([0, 23.5, 120])('显示实时解码速率 %s，包含暂停后的零值', (decodeFps) => {
    expect(
      createPlaybackInfoRows({
        engine: 'compat',
        backend: 'webcodecs',
        firstFrame: true,
        buffering: false,
        width: 1920,
        height: 1080,
        decodeFps,
      }),
    ).toContainEqual({ label: '实时解码 FPS', value: `${decodeFps.toFixed(1)} fps` })
  })
  it.each(['native', 'compat'] as const)('%s 显示采样帧率并保留三位小数', (engine) => {
    expect(
      createPlaybackInfoRows({
        engine,
        backend: 'native',
        firstFrame: true,
        buffering: false,
        width: 1920,
        height: 1080,
        videoFrameRate: 24000 / 1001,
      }),
    ).toContainEqual({ label: '视频帧率', value: '约 23.976 fps' })
  })
  it('报告实际解码线程，不把 Canvas 笼统标成软件解码', () => {
    const base = {
      engine: 'compat' as const,
      firstFrame: true,
      buffering: false,
      width: 1920,
      height: 1080,
    }
    expect(createPlaybackInfoRows({ ...base, backend: 'webcodecs' })).toContainEqual({
      label: '视频解码',
      value: 'WebCodecs',
    })
    expect(
      createPlaybackInfoRows({ ...base, backend: 'hevc-wasm', decodeThreads: 4 }),
    ).toContainEqual({ label: '解码线程', value: '4' })
  })
})

describe('播放性能面板', () => {
  const base = {
    engine: 'compat' as const,
    backend: 'webcodecs' as const,
    firstFrame: true,
    buffering: false,
    width: 1920,
    height: 1080,
  }
  it('区分浏览器和兼容内核丢帧，原生播放不显示无法采集的取帧和音频数据', () => {
    expect(
      createPerformanceRows({ ...base, engine: 'native', renderFps: 0, droppedFrames: 2 }),
    ).toEqual([
      { label: '实时呈现 FPS', value: '0.0 fps' },
      { label: '浏览器丢帧', value: '2' },
    ])
    expect(createPerformanceRows(base)).toHaveLength(3)
  })
  it.each([
    [23, '画面快 23 ms'],
    [-32, '画面慢 32 ms'],
    [0, '0 ms'],
    [undefined, '暂无数据'],
  ] as const)('估算偏差 %s', (videoOffsetMs, value) => {
    const rows = createPerformanceRows({
      ...base,
      audioOutputChannels: 2,
      videoOffsetMs,
      audioAheadMs: 0,
      frameWaitP95Ms: 12.3,
    })
    expect(rows).toContainEqual({ label: '音画偏差（估算）', value })
    expect(rows).toContainEqual({ label: '音频预排', value: '0 ms' })
    expect(rows).toContainEqual({ label: '取帧耗时 P95', value: '12 ms' })
  })
})
