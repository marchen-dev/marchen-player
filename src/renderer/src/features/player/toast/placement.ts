const margin = 16

/** 优先留出设置侧栏，窄窗口仍需完整显示通知和操作。 */
export function noticePanelInset(viewport: number, notice: number, panel: number) {
  return panel + notice + 2 * margin <= viewport ? panel : 0
}

/** 控制栏可拖动，按通知实际占用的右下角矩形判断遮挡。 */
export function noticeBottom(
  viewport: { width: number; height: number },
  notice: { width: number; height: number },
  controller: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'> | null,
) {
  const right = viewport.width - margin
  const bottom = viewport.height - margin
  if (
    !controller ||
    controller.right <= right - notice.width ||
    controller.left >= right ||
    controller.top >= bottom ||
    controller.bottom <= bottom - notice.height
  )
    return margin
  const above = viewport.height - controller.top + 12
  return above + notice.height + margin <= viewport.height ? above : margin
}
