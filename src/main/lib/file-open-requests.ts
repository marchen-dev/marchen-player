import { randomUUID } from 'node:crypto'
import { isAbsolute, win32 } from 'node:path'
import { isVideoFile } from './file-open'

/** 单播放器在尚未就绪时只保留最新的打开意图，避免并发导入相互覆盖。 */
export class FileOpenRequests {
  private torrents: Array<{ id: string; path: string }> = []
  private torrentDeliver?: (request: { id: string; path: string }) => void
  private sentTorrent?: string
  private pending: string | undefined
  private deliver: ((path: string) => void) | undefined
  private wake: (() => void) | undefined
  private pendingActivation = false

  activateWindow() {
    if (this.wake) this.wake()
    else this.pendingActivation = true
  }

  request(path: string) {
    if (/\.torrent$/i.test(path)) {
      if (this.torrents.length >= 32 || this.torrents.some((item) => item.path === path)) return
      this.torrents.push({ id: randomUUID(), path })
      this.wake?.()
      this.flushTorrent()
      return
    }
    if (!isVideoFile(path)) return
    this.pending = path
    this.wake?.()
    this.flush()
  }

  requestFromArgv(argv: readonly string[]) {
    for (const path of argv) if (isAbsolute(path) || win32.isAbsolute(path)) this.request(path)
  }

  setWindowOpener(wake: () => void) {
    this.wake = wake
    if (this.pendingActivation || this.pending || this.torrents.length) wake()
    this.pendingActivation = false
  }

  rendererReady(deliver: (path: string) => void) {
    this.deliver = deliver
    this.flush()
  }

  // Hash 路由切换也会触发 did-start-loading，但原页面的 IPC 监听仍在，不会重新注册。
  navigationStarted(details: { isMainFrame: boolean; isSameDocument: boolean }) {
    if (details.isMainFrame && !details.isSameDocument) this.rendererUnavailable()
  }

  rendererUnavailable() {
    this.deliver = undefined
    this.torrentDeliver = undefined
    this.sentTorrent = undefined
  }

  torrentReady(deliver: (request: { id: string; path: string }) => void) {
    this.torrentDeliver = deliver
    this.flushTorrent()
  }
  torrentHandled(id: string) {
    if (this.torrents[0]?.id !== id) return
    this.torrents.shift()
    this.sentTorrent = undefined
    this.flushTorrent()
  }
  private flushTorrent() {
    const first = this.torrents[0]
    if (!first || !this.torrentDeliver || first.id === this.sentTorrent) return
    this.sentTorrent = first.id
    this.torrentDeliver(first)
  }
  private flush() {
    if (!this.pending || !this.deliver) return
    const path = this.pending
    this.pending = undefined
    this.deliver(path)
  }
}

export const fileOpenRequests = new FileOpenRequests()
