import type { BrowserWindow, Rectangle } from 'electron'

function inside(bounds: Rectangle, area: Rectangle) {
  return {
    ...bounds,
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - bounds.width)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - bounds.height)),
  }
}

// 按内容区计算画面比例，保留系统边框和标题栏的尺寸。
export function fitPlaybackBounds(
  bounds: Rectangle,
  content: Rectangle,
  area: Rectangle,
  ratio: number,
  preferredWidth: number,
  anchor = bounds,
) {
  const dx = bounds.width - content.width
  const dy = bounds.height - content.height
  const availableWidth = Math.max(1, area.width - dx)
  const availableHeight = Math.max(1, area.height - dy)
  const target = Math.min(preferredWidth, availableWidth, availableHeight * ratio)
  const width = Math.max(1, Math.round(target)) + dx
  const height = Math.max(1, Math.round(target / ratio)) + dy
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

export function createPlaybackSize(win: BrowserWindow, workArea: (bounds: Rectangle) => Rectangle) {
  let original: { bounds: Rectangle; minimum: number[] } | undefined
  let ratio = 0
  let preferredWidth = 0
  let fitted: Rectangle | undefined
  let anchor: Rectangle | undefined
  const apply = () => {
    if (win.isDestroyed() || win.isFullScreen() || win.isMaximized() || win.isMinimized()) return
    if (!ratio) {
      if (!original) return
      win.setAspectRatio(0)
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
    win.setAspectRatio(0)
    win.setMinimumSize(Math.min(400, next.width), Math.min(240, next.height))
    win.setBounds(next, process.platform === 'darwin')
    win.setAspectRatio(ratio)
    fitted = next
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
