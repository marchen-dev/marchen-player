import type { WebContents } from 'electron'
import { EventEmitter } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { createApplicationProtocol, createMediaLease } from './media-protocol'

it.each(['mkv', 'MOV', 'webm', 'm4v', 'm2ts', 'ts', 'ass'])(
  '媒体租约支持 %s 并在页面导航时撤销',
  async (extension) => {
    const root = await mkdtemp(join(tmpdir(), 'marchen-protocol-'))
    const owner = Object.assign(new EventEmitter(), {
      id: 901,
      isDestroyed: () => false,
      getURL: () => 'marchen://app/index.html',
    })
    try {
      const path = join(root, `片名 # %.${extension}`)
      await writeFile(path, 'test-video')
      const lease = await createMediaLease(path, owner as unknown as WebContents)
      const handle = createApplicationProtocol(root)
      owner.emit('did-start-navigation', { isMainFrame: true, isSameDocument: true })
      expect((await handle(new Request(lease.url, { method: 'HEAD' }))).status).toBe(200)
      owner.emit('did-start-navigation', { isMainFrame: true, isSameDocument: false })
      expect((await handle(new Request(lease.url, { method: 'HEAD' }))).status).toBe(404)
    } finally {
      owner.emit('destroyed')
      await rm(root, { recursive: true })
    }
  },
)

it('远程失败保留状态，已经重试过的请求通知 SDK 不再重试', async () => {
  const { RemoteMediaError } = await import('@marchen-dev/shared/media/remote')
  const { remoteFailureResponse } = await import('./media-protocol')
  for (const [code, status] of [
    ['access', 403],
    ['access', 503],
    ['changed', 412],
    ['range', 416],
  ] as const) {
    const response = remoteFailureResponse(
      new RemoteMediaError(code, 'test', code === 'access' ? status : undefined),
    )
    expect(response.status).toBe(status)
    expect(response.headers.get('X-Marchen-Retry-Exhausted')).toBe('1')
  }
})
