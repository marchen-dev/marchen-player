import type { EncodedPacket, EncodedPacketSink } from 'mediabunny'

type Packets = Pick<EncodedPacketSink, 'getKeyPacket' | 'getNextKeyPacket' | 'getFirstKeyPacket'>
const verify = { verifyKeyPackets: true }
const REMOTE_LOOKAHEAD_MS = 60

/** 只保留最近一段的两个压缩包，跨过中点才需要解码另一张图。 */
export class NearestKeyframe {
  private range?: { before: EncodedPacket; after: EncodedPacket | null }
  private pending = false

  constructor(
    private packets: Packets,
    private remote: boolean,
  ) {}

  async find(time: number) {
    const range = this.range
    if (range && time >= range.before.timestamp && (!range.after || time <= range.after.timestamp))
      return this.choose(time, range.before, range.after)

    const before = await this.packets.getKeyPacket(time, verify)
    if (!before) return this.packets.getFirstKeyPacket(verify)
    if (before.timestamp >= time || this.pending) return before

    // MediaBunny 不支持单独中止下一包读取。超时后不再等待，也不堆积新的预读。
    let timer: ReturnType<typeof setTimeout> | undefined
    this.pending = true
    const lookup = this.packets
      .getNextKeyPacket(before, verify)
      .catch(() => undefined)
      .finally(() => {
        this.pending = false
      })
    try {
      const after = this.remote
        ? await Promise.race([
            lookup,
            new Promise<undefined>((resolve) => {
              timer = setTimeout(resolve, REMOTE_LOOKAHEAD_MS, undefined)
            }),
          ])
        : await lookup
      if (after === undefined || (after && after.timestamp <= before.timestamp)) return before
      this.range = { before, after }
      return this.choose(time, before, after)
    } finally {
      clearTimeout(timer)
    }
  }

  private choose(time: number, before: EncodedPacket, after: EncodedPacket | null) {
    return after && after.timestamp - time < time - before.timestamp ? after : before
  }
}
