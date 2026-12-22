import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { EncodedPacketSink } from 'mediabunny'
import { expect, it } from 'vitest'
import { MediaSourceOwner } from '../source-owner'
import { loadSubtitleFonts } from '../subtitles/fonts'

// 保留自造样片的 EBML 头、Info、Tracks 和媒体数据。去掉 SeekHead，确保只能靠顺序扫描找到附件。
const sample = readFileSync(join(__dirname, 'fixtures/pgs/no-cues.mkv'))
const segment = sample.indexOf(Buffer.from('18538067', 'hex'))
const info = sample.lastIndexOf(Buffer.from('1549a966', 'hex'))
const header = Buffer.concat([sample.subarray(0, segment + 4), Buffer.of(0xFF)])
const media = sample.subarray(info)

// 用稀疏区间模拟大载荷，避免在测试中分配几十 MiB。
function sourceWith(metadata: Buffer, gap = 0) {
  const prefix = Buffer.concat([header, metadata])
  const offset = prefix.length + gap
  return {
    size: offset + media.length,
    read: async (start: number, end: number) => {
      const data = Buffer.alloc(end - start)
      if (start < prefix.length) prefix.copy(data, 0, start, Math.min(end, prefix.length))
      if (end > offset)
        media.copy(data, Math.max(0, offset - start), Math.max(0, start - offset), end - offset)
      return data
    },
  }
}

it.each(['1941a469', '1254c367'])('首个 Cluster 前的超大区块 %s 不阻塞视频首包', async (id) => {
  const size = 64 * 1024 * 1024
  const source = sourceWith(Buffer.from(id + (0x10000000 | size).toString(16), 'hex'), size)
  const owner = new MediaSourceOwner({ kind: 'electron', source, release() {} })
  const lease = owner.acquire()
  try {
    const track = await lease.input.getPrimaryVideoTrack()
    expect(track).toBeTruthy()
    const packet = await new EncodedPacketSink(track!).getFirstPacket()
    expect(packet?.data.byteLength).toBeGreaterThan(0)
  } finally {
    lease.release()
  }
})

it('没有 SeekHead 时仍可按需读取多个附件区块中的字体', async () => {
  const element = (id: string, ...parts: Buffer[]) => {
    const data = Buffer.concat(parts)
    return Buffer.concat([Buffer.from(id, 'hex'), Buffer.of(0x80 | data.length), data])
  }
  const font = (uid: number) =>
    element(
      '1941a469',
      element(
        '61a7',
        element('46ae', Buffer.of(uid)),
        element('466e', Buffer.from(`${uid}.otf`)),
        element('4660', Buffer.from('font/otf')),
        element('465c', Buffer.from('OTTO')),
      ),
    )
  const fonts = await loadSubtitleFonts(sourceWith(Buffer.concat([font(1), font(2)])))
  try {
    expect(fonts.warning).toBeUndefined()
    expect(fonts.urls).toHaveLength(2)
  } finally {
    fonts.close()
  }
})
