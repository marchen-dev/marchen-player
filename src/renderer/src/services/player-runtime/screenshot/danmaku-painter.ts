import type { DanmakuShot } from '../danmaku/danmaku-shot'
import { DANMAKU_LINE_HEIGHT, DANMAKU_TEXT_SHADOWS } from '../danmaku/danmaku-shot'

/** 重画弹幕用到的画布能力；Canvas 与 OffscreenCanvas 的 2D 上下文都满足 */
export type DanmakuPaintContext = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'fillText'
  | 'measureText'
  | 'font'
  | 'fillStyle'
  | 'globalAlpha'
  | 'shadowColor'
  | 'shadowBlur'
  | 'shadowOffsetX'
  | 'shadowOffsetY'
  | 'textBaseline'
  | 'textAlign'
> & { lang?: string }

/** 远大于任何输出画布宽度的水平位移，用来把文字本体移出画布、只留下阴影 */
const SHADOW_ONLY_SHIFT = 100_000

/** 弹幕层坐标 → 输出画布坐标：先平移，再按比例缩放 */
export interface DanmakuPaintTransform {
  scale: number
  offsetX: number
  offsetY: number
}

/**
 * 把弹幕快照画到画布上，尽量还原 DOM 的样子。
 *
 * - 字号、坐标、阴影都按 scale 缩放，保证与画面的比例和屏幕上一致；
 * - 基线按 DOM 行盒计算：行高 1.35 倍字号，字体内容区在行盒内上下居中（半行距）；
 * - 两层 text-shadow 逐层只画阴影，最后画一次文字盖在上面，与浏览器"阴影在下、文字在上"的叠放一致。
 */
export function paintDanmaku(
  context: DanmakuPaintContext,
  shots: ReadonlyArray<DanmakuShot>,
  { scale, offsetX, offsetY }: DanmakuPaintTransform,
  lang?: string,
) {
  context.save()
  // 汉字字形按内容语言选取，与屏幕上标注了 lang 的弹幕层一致；不支持的环境忽略
  if (lang && 'lang' in context) context.lang = lang
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  for (const shot of shots) {
    const fontSize = shot.fontSize * scale
    context.font = `${shot.fontWeight} ${fontSize}px ${shot.fontFamily}`
    const metrics = context.measureText(shot.text)
    const ascent = metrics.fontBoundingBoxAscent
    const descent = metrics.fontBoundingBoxDescent
    const lineHeight = fontSize * DANMAKU_LINE_HEIGHT
    const top = (shot.y - offsetY) * scale
    // 缺少字体度量时退回按 0.8 / 0.2 估算的上升与下降
    const contentAscent = Number.isFinite(ascent) ? ascent : fontSize * 0.8
    const contentDescent = Number.isFinite(descent) ? descent : fontSize * 0.2
    const baseline = top + (lineHeight - contentAscent - contentDescent) / 2 + contentAscent
    const x = (shot.x - offsetX) * scale

    context.globalAlpha = shot.opacity
    context.fillStyle = shot.color
    for (const shadow of DANMAKU_TEXT_SHADOWS) {
      // 只要阴影：文字本体画到画布外，阴影按同样的距离偏移回来。
      // 否则半透明弹幕的文字会被叠画多次，比屏幕上更不透明。
      context.shadowColor = shadow.color
      context.shadowBlur = shadow.blur * scale
      context.shadowOffsetX = shadow.x * scale + SHADOW_ONLY_SHIFT
      context.shadowOffsetY = shadow.y * scale
      context.fillText(shot.text, x - SHADOW_ONLY_SHIFT, baseline)
    }
    context.shadowColor = 'transparent'
    context.shadowBlur = 0
    context.shadowOffsetX = 0
    context.shadowOffsetY = 0
    context.fillText(shot.text, x, baseline)
  }
  context.restore()
}
