import type { CompatSource } from '../compat/protocol'
import { afterEach, expect, it, vi } from 'vitest'
import { CompatDecoderClient } from '../compat/client'
import { decoderLimits } from '../compat/decoder-limits'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const remote: CompatSource = { kind: 'url', url: 'marchen://media/test', remote: true }
const local: CompatSource = { kind: 'url', url: 'marchen://media/local' }

it.each([
  { source: remote, videoOnly: false, mib: 128, ms: 45000 },
  { source: remote, videoOnly: true, mib: 32, ms: 15000 },
  { source: local, videoOnly: false, mib: 32, ms: 15000 },
])('缓存与后续取帧超时使用同一策略 $mib MiB / $ms ms', async ({ source, videoOnly, mib, ms }) => {
  expect(decoderLimits(source, videoOnly).cacheBytes).toBe(mib * 1024 * 1024)
  vi.useFakeTimers()
  const terminate = vi.fn()
  vi.stubGlobal(
    'Worker',
    class {
      terminate = terminate
      onmessage?: (event: unknown) => void
      postMessage(command: { type: string }) {
        if (command.type === 'open') this.onmessage?.({ data: { ...command, type: 'ready' } })
      }
    },
  )
  const client = new CompatDecoderClient()
  await client.request({ type: 'open', source, assetBase: '/', videoOnly })
  const frame = client.request({ type: 'video' })
  vi.advanceTimersByTime(ms - 1)
  expect(terminate).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  await expect(frame).rejects.toThrow('媒体解码响应超时')
  expect(terminate).toHaveBeenCalledOnce()
})
