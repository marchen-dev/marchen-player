import type { DB_Library } from '@renderer/database/schemas/library'
import { nextLocalBackdrop, selectBackdrop } from '@renderer/page/library/artwork'
import { cachedBackdrop, loadBackdrop } from '@renderer/services/library/scenes'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const hasArtwork = vi.hoisted(() => vi.fn())
vi.mock('@renderer/lib/client', () => ({ ipcClient: { app: { hasArtwork } } }))
vi.mock('@renderer/services/telemetry/operational-errors', () => ({
  reportOperationalError: vi.fn(),
}))
vi.mock('@renderer/services/library/scenes', () => ({
  backdropUrl: (item: DB_Library) => item.artwork?.backdropPath,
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
  it.each([true, false])('只有磁盘命中时延长本地解码时间 %s', async (hit) => {
    hasArtwork.mockResolvedValue(hit)
    vi.mocked(loadBackdrop).mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 700, frame)),
    )
    const commit = vi.fn()
    selectBackdrop({ ...item, artwork: { backdropPath: '/art.jpg' } }, commit)
    await vi.advanceTimersByTimeAsync(800)
    expect(commit.mock.calls).toEqual([[hit ? frame : undefined]])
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

describe('轮播截图按需解码', () => {
  it('横幅未决时保持顺序，满四张后不再读取截图', () => {
    expect(nextLocalBackdrop([undefined, null], [])).toBe(-1)
    expect(nextLocalBackdrop([frame, frame, frame, frame, null], [])).toBe(-1)
    expect(nextLocalBackdrop([frame, frame, frame, null, null], [null, null, null, frame])).toBe(-1)
  })
  it('横幅缺失时仅处理下一个候选，跳过已经失败的截图', () => {
    expect(nextLocalBackdrop([frame, null, null], [])).toBe(1)
    expect(nextLocalBackdrop([frame, null, null], [null, null])).toBe(2)
  })
})
