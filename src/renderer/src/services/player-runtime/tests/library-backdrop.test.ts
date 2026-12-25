import type { DB_Library } from '@renderer/database/schemas/library'
import { selectBackdrop } from '@renderer/page/library/artwork'
import { cachedBackdrop, loadBackdrop } from '@renderer/services/library/scenes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@renderer/services/library/scenes', () => ({
  cachedBackdrop: vi.fn(),
  loadBackdrop: vi.fn(),
}))
const item = { animeId: 1 } as DB_Library
const frame = { src: 'backdrop', hue: 0 }

describe('影视库横幅首次选图', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.resetAllMocks()
  })
  it('解码在截止前完成，直接展示横幅', async () => {
    vi.mocked(loadBackdrop).mockResolvedValue(frame)
    const commit = vi.fn()
    selectBackdrop(item, commit)
    await vi.advanceTimersByTimeAsync(500)
    expect(commit.mock.calls).toEqual([[frame]])
  })
  it('超时回退后，迟到的横幅不能覆盖本次选择', async () => {
    vi.mocked(loadBackdrop).mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 700, frame)),
    )
    const commit = vi.fn()
    selectBackdrop(item, commit)
    await vi.advanceTimersByTimeAsync(299)
    expect(commit).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(commit.mock.calls).toEqual([[undefined]])
    await vi.advanceTimersByTimeAsync(400)
    expect(commit).toHaveBeenCalledTimes(1)
  })
  it('图片已解码但取色未结束时，仍采用横幅', async () => {
    vi.mocked(loadBackdrop).mockReturnValue(new Promise(() => {}))
    vi.mocked(cachedBackdrop).mockReturnValue(frame)
    const commit = vi.fn()
    selectBackdrop(item, commit)
    await vi.advanceTimersByTimeAsync(300)
    expect(commit.mock.calls).toEqual([[frame]])
  })
  it('离开页面时撤销选择', async () => {
    vi.mocked(loadBackdrop).mockResolvedValue(frame)
    const commit = vi.fn()
    const cancel = selectBackdrop(item, commit)
    cancel()
    await vi.advanceTimersByTimeAsync(500)
    expect(commit).not.toHaveBeenCalled()
  })
})
