import { expect, it } from 'vitest'
import { noticeBottom, noticePanelInset } from '../toast/placement'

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

it('提示避让设置侧栏后按剩余空间避让控制栏，窄窗口不裁掉提示', () => {
  const inset = noticePanelInset(1000, 180, 380)
  expect(inset).toBe(380)
  expect(
    noticeBottom(
      { width: 1000 - inset, height: 600 },
      { width: 180, height: 44 },
      { left: 120, right: 620, top: 490, bottom: 576 },
    ),
  ).toBe(122)
  expect(noticePanelInset(591, 180, 380)).toBe(0)
  expect(noticePanelInset(592, 180, 380)).toBe(380)
})
