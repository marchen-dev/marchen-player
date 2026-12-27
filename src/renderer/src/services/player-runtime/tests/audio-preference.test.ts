import { describe, expect, it, vi } from 'vitest'
import { findAudioFallback, restoreAudioPreference } from '../audio-preference'

const primary = { id: 2, label: '日语', language: 'jpn', codec: 'eac3', channels: 6, default: true }
const alternate = { ...primary, id: 3, label: '英语', language: 'eng', default: false }
describe('稳定音轨偏好', () => {
  it('重新核对描述，不把复用的编号当作旧音轨', () => {
    expect(restoreAudioPreference([primary, alternate], alternate)).toBe(3)
    expect(restoreAudioPreference([primary, alternate], { ...alternate, language: 'en' })).toBe(3)
    expect(restoreAudioPreference([primary, { ...alternate, id: 8 }], alternate)).toBe(8)
    expect(restoreAudioPreference([primary, { ...alternate, language: 'fra' }], alternate)).toBe(2)
  })
  it('描述有歧义且原编号消失时使用显式默认', () => {
    expect(
      restoreAudioPreference(
        [primary, { ...alternate, id: 8 }, { ...alternate, id: 9 }],
        alternate,
        2,
      ),
    ).toBe(2)
  })
})

describe('空音轨回退', () => {
  it.each([0, -0.02, 12, undefined])('时间戳为 %s 时不探测其他音轨', async (time) => {
    const first = vi.fn(async () => time)
    expect(await findAudioFallback([primary, alternate], primary.id, first)).toBeUndefined()
    expect(first).toHaveBeenCalledExactlyOnceWith(primary.id)
  })

  it('选中的历史音轨为空时优先保留语言，其次使用默认轨', async () => {
    const saved = { ...alternate, id: 4 }
    const timestamp = async (id: number) => (id === saved.id ? null : 0)
    expect(await findAudioFallback([primary, alternate, saved], saved.id, timestamp)).toBe(3)
    expect(await findAudioFallback([saved, primary], saved.id, timestamp)).toBe(2)
  })

  it('跳过无编码、未知和空的替代轨道，找不到时保留原选择', async () => {
    const tracks = [
      primary,
      alternate,
      { ...alternate, id: 4, codec: null },
      { ...alternate, id: 5 },
    ]
    const first = vi.fn(async (id: number) => (id === 5 ? undefined : null))
    expect(await findAudioFallback(tracks, primary.id, first)).toBeUndefined()
    expect(first).not.toHaveBeenCalledWith(4)
  })

  it('没有可选音轨时不读取首包', async () => {
    const first = vi.fn(async () => null)
    expect(await findAudioFallback([primary], primary.id, first)).toBeUndefined()
    expect(first).not.toHaveBeenCalled()
  })
})
