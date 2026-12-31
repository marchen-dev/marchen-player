interface Slot {
  x: number
  y: number
  width: number
  height: number
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))

/** 选中最近一行，再在相邻中心之间插值，兼容不等宽标签和两行倍速。 */
export function slidePosition(slots: Slot[], origin: number, dx: number, dy: number) {
  const start = slots[origin]
  const y = start.y + dy
  const row = slots.reduce((best, item) =>
    Math.abs(item.y - y) < Math.abs(best.y - y) ? item : best,
  )
  const items = slots.filter((item) => item.y === row.y)
  const x = clamp(start.x + dx, items[0].x, items[items.length - 1].x)
  const right = items.findIndex((item) => item.x >= x)
  const b = items[right]
  const a = items[Math.max(0, right - 1)]
  const t = a === b ? 1 : (x - a.x) / (b.x - a.x)
  // 中心附近放缓，让胶囊有轻微吸附感。
  const progress = t + 0.45 * t * (1 - t) * (2 * t - 1)
  return {
    x: a.x + progress * (b.x - a.x),
    y: clamp(y, slots[0].y, slots[slots.length - 1].y),
    width: a.width + progress * (b.width - a.width),
    height: row.height,
    index: slots.indexOf(t < 0.5 ? a : b),
  }
}

export function switchProgress(checked: boolean, dx: number, travel: number) {
  return clamp((checked ? 1 : 0) + dx / travel, 0, 1)
}
