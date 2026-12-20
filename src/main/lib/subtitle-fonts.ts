import { WebContentsView } from 'electron'

// 只在内置字体缺字时探测。独立沙箱页面避免占用播放器的调试连接或改变播放页布局。
async function probe(view: WebContentsView, text: string): Promise<string[]> {
  const page = view.webContents
  // 仅传入数字字符引用，不执行来自字幕的脚本或标记。
  const chars = Array.from(text, (char) => `&#${char.codePointAt(0)};`).join('')
  const html = `<!doctype html><meta charset=utf-8><body lang="zh-CN" style="font:24px sans-serif">${chars}</body>`
  await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
  const session = page.debugger
  session.attach('1.3')
  await session.sendCommand('DOM.enable')
  await session.sendCommand('CSS.enable')
  const { root } = await session.sendCommand('DOM.getDocument')
  const { nodeId } = await session.sendCommand('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: 'body',
  })
  const { fonts } = await session.sendCommand('CSS.getPlatformFontsForNode', { nodeId })
  return fonts.map((font: { postScriptName: string }) => font.postScriptName).filter(Boolean)
}

export async function findSubtitleFallbacks(text: string): Promise<string[]> {
  if (!text || typeof text !== 'string' || text.length > 2048) return []
  const view = new WebContentsView({ webPreferences: { sandbox: true, javascript: false } })
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      probe(view, text),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('字幕备用字体查询超时')), 1200)
      }),
    ])
  } finally {
    clearTimeout(timer)
    if (!view.webContents.isDestroyed()) view.webContents.close()
  }
}
