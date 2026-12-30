import type { DanmakuItem, DanmakuMode } from '@marchen-dev/player/danmaku'

export interface DandanplayComment {
  cid: number
  m: string
  p: string
}

export const convertDandanplayComments = (
  comments: ReadonlyArray<DandanplayComment>,
): DanmakuItem[] => {
  const items: DanmakuItem[] = []
  let ordered = true
  for (const [index, comment] of comments.entries()) {
    if (typeof comment?.p !== 'string' || typeof comment.m !== 'string' || !comment.m.trim())
      continue
    const [timeValue, modeValue, colorValue] = comment.p.split(',', 3)
    if (!timeValue?.trim()) continue
    const time = Math.max(0, Number(timeValue))
    if (!Number.isFinite(time)) continue
    if (time < (items.at(-1)?.time ?? 0)) ordered = false
    items.push({
      id: `${comment.cid}:${index}`,
      time,
      text: comment.m,
      mode: parseMode(Number(modeValue)),
      color: parseColor(colorValue),
    })
  }
  // 合并后的条目通常已有序，独立调用仍兼容乱序输入。
  return ordered ? items : items.sort((left, right) => left.time - right.time)
}

const parseMode = (value: number): DanmakuMode => {
  if (value === 4) return 'bottom'
  if (value === 5) return 'top'
  return 'scroll'
}

const MAX_RGB = 2 ** 24 - 1
const parseColor = (value = '') => {
  // 弹弹play 返回十进制颜色，本地 B 站转换使用 #RRGGBB。拒绝只解析合法前缀。
  const color = value.trim()
  if (/^#[\da-f]{6}$/i.test(color)) return color.toLowerCase()
  const parsed = color ? Number(color) : NaN
  const safeValue = Number.isInteger(parsed) ? Math.min(MAX_RGB, Math.max(0, parsed)) : MAX_RGB
  return `#${safeValue.toString(16).padStart(6, '0')}`
}
