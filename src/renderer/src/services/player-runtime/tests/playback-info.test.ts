import { describe, expect, it } from 'vitest'
import { createPlaybackInfoRows } from '../playback-info'

describe('播放信息', () => {
  it.each([0, 23.5, 120])('显示实时解码速率 %s，包含暂停后的零值', (decodeFps) => {
    expect(
      createPlaybackInfoRows(
        {
          engine: 'compat',
          backend: 'webcodecs',
          firstFrame: true,
          buffering: false,
          width: 1920,
          height: 1080,
          decodeFps,
        },
        true,
      ),
    ).toContainEqual({ label: '实时解码 FPS', value: `${decodeFps.toFixed(1)} fps` })
  })
  it.each(['native', 'compat'] as const)('%s 显示采样帧率并保留三位小数', (engine) => {
    expect(
      createPlaybackInfoRows(
        {
          engine,
          backend: 'native',
          firstFrame: true,
          buffering: false,
          width: 1920,
          height: 1080,
          videoFrameRate: 24000 / 1001,
        },
        false,
      ),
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
    expect(createPlaybackInfoRows({ ...base, backend: 'webcodecs' }, true)).toContainEqual({
      label: '视频解码',
      value: 'WebCodecs',
    })
    expect(
      createPlaybackInfoRows({ ...base, backend: 'hevc-wasm', decodeThreads: 4 }, true),
    ).toContainEqual({ label: '解码线程', value: '4' })
  })
})

describe('开发者模式开关', () => {
  const info = {
    engine: 'native' as const,
    backend: 'native' as const,
    firstFrame: true,
    buffering: false,
    width: 1920,
    height: 1080,
    videoFrameRate: 24,
    decodeFps: 0,
    sourceTransfer: 'bt709',
  }
  it.each([
    ['avc', 'H.264'],
    ['hevc', 'H.265'],
    ['av1', 'AV1'],
    ['vp9', 'VP9'],
    ['prores', 'ProRes'],
  ])('开关两种状态都显示 %s，关闭时仅显示基础信息', (videoCodec, label) => {
    const media = { ...info, videoCodec }
    const codec = { label: '视频编码', value: label }
    expect(createPlaybackInfoRows(media, false)).toEqual([
      codec,
      { label: '分辨率', value: '1920 × 1080' },
      { label: '视频帧率', value: '约 24 fps' },
    ])
    expect(createPlaybackInfoRows({ ...media, engine: 'compat' }, true)).toContainEqual(codec)
  })
  it.each([undefined, 'unknown', ''])('未识别编码 %s 仅开启开发者模式时显示占位', (videoCodec) => {
    const media = { ...info, videoCodec }
    expect(createPlaybackInfoRows(media, false).some((row) => row.label === '视频编码')).toBe(false)
    expect(createPlaybackInfoRows(media, true)).toContainEqual({
      label: '视频编码',
      value: '暂无数据',
    })
  })
})
