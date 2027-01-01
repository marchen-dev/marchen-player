import type { BrowserWindow, Rectangle, WillResizeDetails } from 'electron'

type Size = Pick<Rectangle, 'width' | 'height'>
const lastMoves = new WeakMap<BrowserWindow, { target: Size; actual: Size }>()

// Windows 非整数缩放下，setPosition 会把上次向外取整后的宽高再次用于布局。
// 移动时保持目标尺寸，只有窗口在两次移动之间被调过大小才重新取值。
export function movePlaybackWindowOnWindows(
  win: BrowserWindow,
  bounds: Rectangle,
  x: number,
  y: number,
) {
  if (bounds.x === x && bounds.y === y) return
  const last = lastMoves.get(win)
  const { width, height } = bounds
  const target =
    last && last.actual.width === width && last.actual.height === height
      ? last.target
      : { width, height }
  win.setBounds({ x, y, ...target })
  lastMoves.set(win, { target, actual: win.getBounds() })
}

function inside(bounds: Rectangle, area: Rectangle) {
  return {
    ...bounds,
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - bounds.width)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height)),
  }
}

// 按内容区计算画面比例，保留系统边框和标题栏的尺寸。
function fitSize(bounds: Size, content: Size, area: Size, ratio: number, preferredWidth: number) {
  const dx = bounds.width - content.width
  const dy = bounds.height - content.height
  const availableWidth = Math.max(1, area.width - dx)
  const availableHeight = Math.max(1, area.height - dy)
  const target = Math.min(preferredWidth, availableWidth, availableHeight * ratio)
  const width = Math.max(1, Math.round(target)) + dx
  const height = Math.max(1, Math.round(target / ratio)) + dy
  return { width, height }
}

export function fitPlaybackBounds(
  bounds: Rectangle,
  content: Rectangle,
  area: Rectangle,
  ratio: number,
  preferredWidth: number,
  anchor = bounds,
) {
  const { width, height } = fitSize(bounds, content, area, ratio, preferredWidth)
  return inside(
    {
      width,
      height,
      x: Math.round(anchor.x + (anchor.width - width) / 2),
      y: Math.round(anchor.y + (anchor.height - height) / 2),
    },
    area,
  )
}

interface ResizeStart {
  bounds: Rectangle
  content: Rectangle
  area: Rectangle
  minimum: number[]
}

function resizePlaybackOnWindows(
  { bounds: start, content, area, minimum }: ResizeStart,
  proposed: Rectangle,
  // Electron 45 的类型漏掉了 Windows 实际发出的 top。
  edge: WillResizeDetails['edge'] | 'top',
  ratio: number,
) {
  const left = edge.includes('left')
  const top = edge.includes('top')
  // Windows 隐藏标题栏时，will-resize 比 getBounds 多出左、右、下三侧的
  // 隐形边框。用未拖动的一侧测量，避免把系统边框计入视频比例。
  const border = Math.max(
    0,
    left ? proposed.x + proposed.width - (start.x + start.width) : start.x - proposed.x,
  )
  const dx = proposed.width - 2 * border - start.width
  const dy = proposed.height - border - start.height
  // 拖角时把指针位移投影到等比例缩放方向，避免横纵轴交替主导导致跳动。
  const delta =
    edge === 'left' || edge === 'right'
      ? dx
      : edge === 'top' || edge === 'bottom'
        ? dy * ratio
        : ((dx * ratio + dy) * ratio) / (ratio * ratio + 1)
  const width = Math.max(
    content.width + delta,
    minimum[0] - (start.width - content.width),
    (minimum[1] - (start.height - content.height)) * ratio,
  )
  const next = fitSize(start, content, area, ratio, width)
  return inside(
    {
      ...next,
      x: left ? start.x + start.width - next.width : start.x,
      y: top ? start.y + start.height - next.height : start.y,
    },
    area,
  )
}

export function createPlaybackSize(
  win: BrowserWindow,
  workArea: (bounds: Rectangle) => Rectangle,
  platform = process.platform,
) {
  let original: { bounds: Rectangle; minimum: number[] } | undefined
  let ratio = 0
  let preferredWidth = 0
  let fitted: Rectangle | undefined
  let anchor: Rectangle | undefined
  let drag: ResizeStart | undefined
  const normal = () =>
    !win.isDestroyed() && !win.isFullScreen() && !win.isMaximized() && !win.isMinimized()
  // Windows 的原生比例锁按系统外框计算，窄竖屏会因此多出上下黑边。
  if (platform === 'win32') {
    win.on('will-resize', (event, proposed, { edge }) => {
      if (!ratio || !original || !normal()) return
      event.preventDefault()
      // 整次手势使用同一个起点，分数缩放的舍入误差不会逐帧累积。
      if (!drag) {
        const bounds = win.getBounds()
        drag = {
          bounds,
          content: win.getContentBounds(),
          area: workArea(bounds),
          minimum: win.getMinimumSize(),
        }
      }
      win.setBounds(resizePlaybackOnWindows(drag, proposed, edge, ratio))
    })
    win.on('resized', () => {
      drag = undefined
    })
  }
  const apply = () => {
    drag = undefined
    if (!normal()) return
    if (!ratio) {
      if (!original) return
      if (platform !== 'win32') win.setAspectRatio(0)
      win.setMinimumSize(original.minimum[0], original.minimum[1])
      win.setBounds(inside(original.bounds, workArea(original.bounds)))
      original = undefined
      return
    }

    const bounds = win.getBounds()
    const content = win.getContentBounds()
    // 从竖屏转回横屏时沿用原宽度，用户手动拖拽后改用新宽度。
    if (!original || !fitted || bounds.width !== fitted.width) preferredWidth = content.width
    // 防止反复旋转时，取整和屏幕边界修正让窗口中心逐渐偏移。
    if (
      !original ||
      !fitted ||
      bounds.x !== fitted.x ||
      bounds.y !== fitted.y ||
      bounds.width !== fitted.width ||
      bounds.height !== fitted.height
    )
      anchor = bounds
    original ??= { bounds, minimum: win.getMinimumSize() }
    const next = fitPlaybackBounds(bounds, content, workArea(bounds), ratio, preferredWidth, anchor)
    if (platform !== 'win32') win.setAspectRatio(0)
    win.setMinimumSize(Math.min(400, next.width), Math.min(240, next.height))
    win.setBounds(next, platform === 'darwin')
    if (platform !== 'win32') win.setAspectRatio(ratio)
    fitted = platform === 'win32' ? win.getBounds() : next
  }
  const update = (value: number) => {
    if (
      ratio === value ||
      !Number.isFinite(value) ||
      (value !== 0 && (value < 0.01 || value > 100))
    )
      return
    ratio = value
    apply()
  }
  // 全屏或最大化期间只记录最新目标，恢复普通窗口后再处理。
  win.on('leave-full-screen', apply)
  win.on('unmaximize', apply)
  win.on('restore', apply)
  win.webContents.on('did-start-navigation', (event) => {
    if (event.isMainFrame && !event.isSameDocument) update(0)
  })
  return update
}
