import type { DanmakuShot } from '@renderer/features/player/danmaku/danmaku-shot'
import {
  DANMAKU_LINE_HEIGHT,
  DANMAKU_TEXT_SHADOWS,
} from '@renderer/features/player/danmaku/danmaku-shot'

/** 重画弹幕用到的画布能力；Canvas 与 OffscreenCanvas 的 2D 上下文都满足 */
export type DanmakuPaintContext = Pick<
  CanvasRenderingContext2D,
  | 'save'
  | 'restore'
  | 'fillText'
  | 'measureText'
  | 'drawImage'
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

/**
 * 半透明弹幕先画进的临时画布。改 width / height 会清空内容并重置上下文状态，
 * 所以每条弹幕使用前都要重新设置字体等属性。
 */
export interface DanmakuScratch {
  canvas: CanvasImageSource & { width: number; height: number }
  context: DanmakuPaintContext
}

/** 远大于任何输出画布宽度的水平位移，用来把文字本体移出画布、只留下阴影 */
const SHADOW_ONLY_SHIFT = 100_000

/** 临时画布四周为阴影（偏移 + 模糊）留出的余量，按缩放前的 CSS 像素计 */
const SHADOW_PADDING = Math.max(
  ...DANMAKU_TEXT_SHADOWS.map(({ x, y, blur }) => Math.max(Math.abs(x), Math.abs(y)) + blur * 2),
)

/** 弹幕层坐标 → 输出画布坐标：先平移，再按比例缩放 */
export interface DanmakuPaintTransform {
  scale: number
  offsetX: number
  offsetY: number
}

const createDefaultScratch = (): DanmakuScratch | null => {
  if (typeof OffscreenCanvas === 'undefined') return null
  const canvas = new OffscreenCanvas(1, 1)
  const context = canvas.getContext('2d')
  return context ? { canvas, context } : null
}

/**
 * 在当前上下文的 (x, baseline) 处画一条弹幕：两层 text-shadow 逐层只画阴影，最后画一次文字盖在上面，
 * 与浏览器"阴影在下、文字在上"的叠放一致。调用方负责设置 font 与 globalAlpha。
 */
function paintText(
  context: DanmakuPaintContext,
  shot: DanmakuShot,
  x: number,
  baseline: number,
  scale: number,
) {
  context.fillStyle = shot.color
  for (const shadow of DANMAKU_TEXT_SHADOWS) {
    // 只要阴影：文字本体画到画布外，阴影按同样的距离偏移回来，避免文字本体被叠画多次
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

/**
 * 把弹幕快照画到画布上，尽量还原 DOM 的样子。
 *
 * - 字号、坐标、阴影都按 scale 缩放，保证与画面的比例和屏幕上一致；
 * - 基线按 DOM 行盒计算：行高 1.35 倍字号，字体内容区在行盒内上下居中（半行距）；
 * - 半透明弹幕先以不透明方式画进临时画布，再整体按透明度贴上去。CSS opacity 作用于"文字 + 阴影"
 *   合成后的整体，文字会遮住自己下方的阴影；若直接用 globalAlpha 逐层画，深色阴影会透过半透明文字，
 *   截图里的弹幕就比屏幕上发黑。
 */
export function paintDanmaku(
  context: DanmakuPaintContext,
  shots: ReadonlyArray<DanmakuShot>,
  { scale, offsetX, offsetY }: DanmakuPaintTransform,
  lang?: string,
  createScratch: () => DanmakuScratch | null = createDefaultScratch,
) {
  let scratch: DanmakuScratch | null | undefined
  const padding = Math.ceil(SHADOW_PADDING * scale) + 2

  context.save()
  // 汉字字形按内容语言选取，与屏幕上标注了 lang 的弹幕层一致；不支持的环境忽略
  if (lang && 'lang' in context) context.lang = lang
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  for (const shot of shots) {
    const fontSize = shot.fontSize * scale
    const font = `${shot.fontWeight} ${fontSize}px ${shot.fontFamily}`
    context.font = font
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

    if (shot.opacity < 1) {
      scratch ??= createScratch()
      if (scratch) {
        const textWidth = Math.max(metrics.width || 0, shot.width * scale)
        const left = Math.floor(x) - padding
        const boxTop = Math.floor(top) - padding
        scratch.canvas.width = Math.ceil(textWidth) + padding * 2 + 1
        scratch.canvas.height = Math.ceil(lineHeight) + padding * 2 + 1
        const layer = scratch.context
        if (lang && 'lang' in layer) layer.lang = lang
        layer.font = font
        layer.textAlign = 'left'
        layer.textBaseline = 'alphabetic'
        layer.globalAlpha = 1
        paintText(layer, shot, x - left, baseline - boxTop, scale)
        context.globalAlpha = shot.opacity
        context.drawImage(scratch.canvas, left, boxTop)
        continue
      }
    }

    // 不透明弹幕，或环境里没有临时画布时，直接画在输出画布上
    context.globalAlpha = shot.opacity
    paintText(context, shot, x, baseline, scale)
  }
  context.restore()
}
