/** 卡片与播放区域边缘、与控制栏之间的间距（CSS 像素） */
export const SCREENSHOT_CARD_MARGIN = 16
const CONTROLLER_GAP = 12

interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

/**
 * 预览卡片在左下角的位置：返回距播放区域底边的距离。
 * 浮动控制栏可以被拖到任何位置；与左下角的卡片重叠时，卡片移到控制栏上方。
 * 坐标都是视口坐标（getBoundingClientRect）。
 */
export function screenshotCardBottom(
  container: Box,
  card: { width: number, height: number },
  controller: Box | null,
): number {
  const base = SCREENSHOT_CARD_MARGIN
  if (!controller) return base
  const left = container.left + SCREENSHOT_CARD_MARGIN
  const right = left + card.width
  const bottom = container.bottom - base
  const top = bottom - card.height
  const overlaps =
    controller.left < right && controller.right > left && controller.top < bottom && controller.bottom > top
  if (!overlaps) return base
  const above = container.bottom - controller.top + CONTROLLER_GAP
  // 控制栏太靠上、上方放不下时保持原位：卡片是临时的，短暂重叠可以接受
  return above + card.height + SCREENSHOT_CARD_MARGIN <= container.bottom - container.top ? above : base
}
