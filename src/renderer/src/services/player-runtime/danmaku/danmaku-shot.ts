/**
 * 弹幕的文字样式常量与"在屏弹幕快照"。
 *
 * 屏幕上的弹幕是 DOM 节点，截图时无法直接画进画布，只能读出每条弹幕此刻的几何与样式，
 * 再在画布上重画一遍。DOM 与画布共用这里的行高、阴影常量，保证两边的样式来自同一份定义。
 */

/** 行高与字号之比（DOM 节点的 line-height） */
export const DANMAKU_LINE_HEIGHT = 1.35

/** 文字阴影：DOM 写成 text-shadow，画布按同样的参数逐层绘制 */
export const DANMAKU_TEXT_SHADOWS = [
  { x: 0, y: 1, blur: 2, color: 'rgb(0 0 0 / 90%)' },
  { x: 1, y: 0, blur: 1, color: 'rgb(0 0 0 / 70%)' },
] as const

export const DANMAKU_TEXT_SHADOW_CSS = DANMAKU_TEXT_SHADOWS.map(
  ({ x, y, blur, color }) => `${x}px ${y}px ${blur}px ${color}`,
).join(', ')

/** 一条在屏弹幕此刻的样子；坐标与尺寸都是相对弹幕层的 CSS 像素 */
export interface DanmakuShot {
  /** 画面上实际显示的文本（开启翻译时可能是译文） */
  text: string
  x: number
  y: number
  width: number
  color: string
  fontSize: number
  fontFamily: string
  fontWeight: string
  /** 自身透明度（淡入淡出）与弹幕层整体透明度之积 */
  opacity: number
}

/** 从 DOM 读出的原始值；与 DOM 无关的换算放在 readDanmakuShot 里，便于测试 */
export interface DanmakuShotSource {
  text: string
  transform: string
  opacity: string
  layerOpacity: string
  width: number
  color: string
  fontSize: string
  fontFamily: string
  fontWeight: string
}

/**
 * 取出 computed transform 中的平移量。
 * WAAPI 动画运行中，getComputedStyle 返回的就是此刻的动画值，计算结果是 matrix() 或 matrix3d()。
 */
export function parseTranslate(transform: string): { x: number, y: number } {
  const match = /^matrix(3d)?\((.+)\)$/.exec(transform.trim())
  if (!match) return { x: 0, y: 0 }
  const values = match[2].split(',').map((value) => Number.parseFloat(value))
  const [x, y] = match[1] ? [values[12], values[13]] : [values[4], values[5]]
  return { x: Number.isFinite(x) ? x : 0, y: Number.isFinite(y) ? y : 0 }
}

const toOpacity = (value: string) => {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 1
}

/** 把一条弹幕的原始值换算成快照；完全透明或没有文字时返回 null */
export function readDanmakuShot(source: DanmakuShotSource): DanmakuShot | null {
  const opacity = toOpacity(source.opacity) * toOpacity(source.layerOpacity)
  const fontSize = Number.parseFloat(source.fontSize)
  if (!source.text || opacity <= 0 || !Number.isFinite(fontSize) || fontSize <= 0) return null
  const { x, y } = parseTranslate(source.transform)
  return {
    text: source.text,
    x,
    y,
    width: source.width,
    color: source.color,
    fontSize,
    fontFamily: source.fontFamily,
    fontWeight: source.fontWeight,
    opacity,
  }
}
