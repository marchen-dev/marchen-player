import { expect, it } from 'vitest'
import { noticeBottom } from '../toast/placement'

it('右下角按实际卡片尺寸避让，隐藏或移开控制栏后归位', () => {
  const viewport = { width: 1000, height: 600 }
  const toast = { width: 180, height: 44 }
  const dock = { left: 180, right: 820, top: 490, bottom: 576 }
  expect(noticeBottom(viewport, toast, dock)).toBe(122)
  expect(noticeBottom(viewport, toast, null)).toBe(16)
  expect(noticeBottom(viewport, toast, { ...dock, right: 750 })).toBe(16)
  expect(noticeBottom(viewport, toast, { ...dock, top: 390, bottom: 470 })).toBe(16)
  expect(
    noticeBottom(viewport, { width: 360, height: 180 }, { ...dock, top: 390, bottom: 470 }),
  ).toBe(222)
})
