import type { SubtitleCue } from '../subtitles/matroska'
import { deflateSync } from 'node:zlib'
import { getSubtitleFailureReason } from '@marchen-dev/shared/media'
import { expect, it } from 'vitest'
import { assDialogue, MatroskaSubtitles } from '../subtitles/matroska'

const concat = (...parts: Uint8Array[]) => new Uint8Array(parts.flatMap((x) => [...x]))
const text = (s: string) => new TextEncoder().encode(s)
const uint = (n: number) => (n < 256 ? new Uint8Array([n]) : new Uint8Array([n >> 16, n >> 8, n]))
const element = (id: number, body: Uint8Array, unknown = false) => {
  const hex = id.toString(16)
  const key = new Uint8Array(hex.match(/../g)!.map((x) => Number.parseInt(x, 16)))
  const size = unknown
    ? new Uint8Array([0xFF])
    : body.length < 127
      ? new Uint8Array([0x80 | body.length])
      : new Uint8Array([0x40 | (body.length >> 8), body.length & 255])
  return concat(key, size, body)
}
const e = element
const header = '[Script Info]\nScriptType: v4.00+\n[V4+ Styles]\nStyle: Test,Arial,20\n[Events]\n'
const track = (number: number, codec: string) =>
  e(
    0xAE,
    concat(
      e(0xD7, uint(number)),
      e(0x73C5, new Uint8Array([255, 255, 255, 255, 255, 255, 255, 254])),
      e(0x83, uint(17)),
      e(0x86, text(codec)),
      e(0x63A2, text(header)),
      e(0x536E, text('中文特效')),
      e(0x22B59C, text('chi')),
      e(0x22B59D, text('zh-Hans')),
      e(0x88, uint(0)),
      e(0x55AA, uint(1)),
    ),
  )
const group = (number: number, payload: string) =>
  e(
    0xA0,
    concat(
      e(0xA1, concat(new Uint8Array([0x80 | number, 0xFF, 0x9C, 0]), text(payload))),
      e(0x9B, uint(1500)),
    ),
  )
const fixture = () =>
  e(
    0x18538067,
    concat(
      e(0x1549A966, e(0x2AD7B1, uint(1000000))),
      e(0x1654AE6B, concat(track(1, 'S_TEXT/ASS'), track(2, 'S_TEXT/SSA'), track(3, 'S_HDMV/PGS'))),
      e(
        0x1F43B675,
        concat(
          e(0xE7, uint(10000)),
          group(1, '2,3,Test,,0,0,0,,你好,世界'),
          group(2, '1,,Test,,0,0,0,,SSA'),
        ),
        true,
      ),
      e(0x1F43B675, concat(e(0xE7, uint(12000)), group(1, '0,0,Test,,0,0,0,,下一句'))),
    ),
    true,
  )
const open = (bytes: Uint8Array = fixture()) =>
  MatroskaSubtitles.open({
    size: bytes.length,
    read: async (start, end) => bytes.slice(start, end),
  })

it('保留多轨元数据、64 位 UID 和 CodecPrivate，识别图片字幕', async () => {
  const reader = await open()
  expect(reader.tracks).toHaveLength(3)
  expect(reader.tracks[0]).toMatchObject({
    uid: '18446744073709551614',
    language: 'zh-Hans',
    title: '中文特效',
    default: false,
    forced: true,
    header,
    supported: true,
  })
  // PGS 已支持，按位图轨处理，不读取 CodecPrivate
  expect(reader.tracks[2]).toMatchObject({ supported: true, kind: 'bitmap', header: '' })
  expect(reader.tracks[0].kind).toBe('text')
  await expect(reader.cues(3).next()).rejects.toThrow('图片字幕')
})
it('读取未知长度 Cluster、非零起点、负偏移及多个 Cluster', async () => {
  const reader = await open()
  const cues: SubtitleCue[] = []
  for await (const cue of reader.cues(1)) cues.push(cue)
  expect(cues.map((x) => [x.start, x.end])).toEqual([
    [9.9, 11.4],
    [11.9, 13.4],
  ])
  expect(assDialogue(cues[0], 'S_TEXT/ASS')).toEqual({
    order: 2,
    line: 'Dialogue: 3,0:00:09.90,0:00:11.40,Test,,0,0,0,,你好,世界',
  })
  const ssa = await reader.cues(2).next()
  expect(assDialogue(ssa.value!, 'S_TEXT/SSA').line).toContain('Dialogue: Marked=0,')
})
it('取消和文件短读立即终止字幕消费者', async () => {
  const reader = await open()
  const abort = new AbortController()
  abort.abort()
  await expect(reader.cues(1, abort.signal).next()).rejects.toThrow()
  await expect(
    MatroskaSubtitles.open({ size: 100, read: async () => new Uint8Array(1) }),
  ).rejects.toThrow('短读')
})
it('拒绝损坏事件，不吞掉文本中的逗号或伪造时间', () => {
  expect(() => assDialogue({ start: 0, end: 1, text: 'broken' }, 'S_TEXT/ASS')).toThrow('字段不足')
})

it('内嵌 UTF8 返回原始文本，损坏轨失败后仍可读取另一轨', async () => {
  const bytes = e(
    0x18538067,
    concat(
      e(0x1549A966, e(0x2AD7B1, uint(1000000))),
      e(0x1654AE6B, concat(track(1, 'S_TEXT/UTF8'), track(2, 'S_TEXT/ASS'))),
      e(
        0x1F43B675,
        concat(e(0xE7, uint(10000)), group(1, '<i>中文</i>\n第二行'), group(2, '坏事件')),
      ),
    ),
  )
  const reader = await open(bytes)
  const bad = await reader.cues(2).next()
  expect(() => assDialogue(bad.value!, 'S_TEXT/ASS')).toThrow()
  const good = await reader.cues(1).next()
  expect(good.value).toEqual({ start: 9.9, end: 11.4, text: '<i>中文</i>\n第二行' })
})

it('相邻 EBML 头部合并读取，缓存命中仍遵守取消', async () => {
  const bytes = fixture()
  let reads = 0
  const reader = await MatroskaSubtitles.open({
    size: bytes.length,
    read: async (start, end) => {
      reads++
      return bytes.slice(start, end)
    },
  })
  expect(reads).toBe(1)
  const abort = new AbortController()
  const cues = reader.cues(1, abort.signal)
  expect((await cues.next()).value?.text).toContain('你好')
  expect(reads).toBe(3)
  abort.abort()
  await expect(cues.next()).rejects.toThrow()
  expect(reads).toBe(3)
})

// 固定宽度位置保持 SeekHead 长度稳定。
const seek = (position: number, chained = false) =>
  e(
    0x114D9B74,
    e(
      0x4DBB,
      concat(
        e(0x53AB, new Uint8Array(chained ? [0x11, 0x4D, 0x9B, 0x74] : [0x1C, 0x53, 0xBB, 0x6B])),
        e(0x53AC, new Uint8Array([position >> 16, position >> 8, position])),
      ),
    ),
  )

const bitmapIndex = e(
  0x1C53BB6B,
  e(
    0xBB,
    concat(
      e(0xB3, uint(1000)),
      e(0xB7, concat(e(0xF7, uint(1)), e(0xF1, uint(300)), e(0xF0, uint(3)))),
    ),
  ),
)

it('链式目录循环、越界或过深时停止跳转，仍能读取轨道目录', async () => {
  const info = e(0x1549A966, new Uint8Array())
  const tracks = e(0x1654AE6B, track(1, 'S_HDMV/PGS'))
  const cluster = e(0x1F43B675, new Uint8Array())
  const tail = seek(0).length + info.length + tracks.length + cluster.length
  const chain = Array.from({ length: 8 }, (_, i) => seek(tail + (i + 1) * seek(0).length, i < 7))
  for (const links of [[seek(0, true)], [seek(0xFFFFFF, true)], chain]) {
    const body = concat(seek(tail, true), info, tracks, cluster, ...links, bitmapIndex)
    const reader = await open(e(0x18538067, body))
    expect(reader.tracks[0].supported).toBe(true)
    expect(await reader.cueIndex(1)).toBeNull()
  }
})

it('目录漏登 Tracks 后的前置索引时保留 PGS 轨', async () => {
  const info = e(0x1549A966, new Uint8Array())
  const tracks = e(0x1654AE6B, track(1, 'S_HDMV/PGS'))
  const head = e(0x114D9B74, new Uint8Array())
  const cluster = e(0x1F43B675, new Uint8Array(100))
  const reader = await open(e(0x18538067, concat(head, info, tracks, bitmapIndex, cluster)))
  expect(reader.tracks[0].supported).toBe(true)
  expect(await reader.cueIndex(1)).toHaveLength(1)
})

it('字幕索引直达 BlockGroup，结果与扫描一致，坏索引回退且不重复输出', async () => {
  const info = e(0x1549A966, e(0x2AD7B1, uint(1000000)))
  const tracks = e(0x1654AE6B, track(1, 'S_TEXT/UTF8'))
  const stamp = e(0xE7, uint(10000))
  const cluster = e(0x1F43B675, concat(stamp, group(1, '索引字幕')))
  const make = (relative: number, includeIndex = true, chained = false) => {
    const clusterPosition = seek(0).length + info.length + tracks.length
    const index = e(
      0x1C53BB6B,
      e(
        0xBB,
        concat(
          e(0xB3, uint(9900)),
          e(
            0xB7,
            concat(e(0xF7, uint(1)), e(0xF1, uint(clusterPosition)), e(0xF0, uint(relative))),
          ),
        ),
      ),
    )
    return e(
      0x18538067,
      concat(
        seek(clusterPosition + cluster.length + (chained ? index.length : 0), chained),
        info,
        tracks,
        cluster,
        includeIndex ? index : e(0xEC, new Uint8Array(100)),
        chained ? seek(clusterPosition + cluster.length) : new Uint8Array(),
      ),
    )
  }
  const collect = async (bytes: Uint8Array) => {
    const reader = await open(bytes)
    const cues: SubtitleCue[] = []
    for await (const cue of reader.cues(1)) cues.push(cue)
    return cues
  }
  const expected = [{ start: 9.9, end: 11.4, text: '索引字幕' }]
  expect(await collect(make(stamp.length))).toEqual(expected)
  const chained = make(stamp.length, true, true)
  const reader = await open(chained)
  const positions = await reader.cueIndex(1, undefined, { remote: true })
  expect(positions).toHaveLength(1)
  expect((await reader.readCueBlock(1, positions![0])).data).toEqual(text('索引字幕'))
  expect(await collect(chained)).toEqual(expected)
  expect(await collect(make(9999))).toEqual(expected)
  expect(await collect(make(stamp.length, false))).toEqual(expected)
})

const emptyEventFixture = (codec: string, payload: string, duration?: number, indexed = false) => {
  const info = e(0x1549A966, e(0x2AD7B1, uint(1000000)))
  const tracks = e(0x1654AE6B, track(1, codec))
  const stamp = e(0xE7, uint(10000))
  const empty = e(0xA0, concat(
    e(0xA1, concat(new Uint8Array([0x81, 0, 0, 0]), text(payload))),
    ...(duration === undefined ? [] : [e(0x9B, uint(duration))]),
  ))
  const good = group(1, '1,0,Test,,0,0,0,,你好,世界')
  const cluster = e(0x1F43B675, concat(stamp, empty, good))
  // 未索引的坏块用来证明有效索引没有退回全扫描。
  const unrelated = indexed
    ? e(0x1F43B675, concat(stamp, e(0xA3, new Uint8Array([0x81, 0, 0, 6]))))
    : new Uint8Array()
  const fixed = (n: number) => new Uint8Array([n >> 16, n >> 8, n])
  const index = (position: number) => e(0x1C53BB6B, concat(
    ...[stamp.length, stamp.length + empty.length].map((relative, i) => e(0xBB, concat(
      e(0xB3, uint(i === 0 ? 10000 : 9900)),
      e(0xB7, concat(e(0xF7, uint(1)), e(0xF1, fixed(position)), e(0xF0, fixed(relative)))),
    ))),
  ))
  const cues = indexed ? index(info.length + tracks.length + index(0).length + unrelated.length) : new Uint8Array()
  return e(0x18538067, concat(info, tracks, cues, unrelated, cluster))
}

it.each(['S_TEXT/ASS', 'S_TEXT/SSA', 'S_ASS', 'S_SSA'])(
  '%s 扫描和索引均跳过显式零时长事件，保留后续文本和逗号', async (codec) => {
    for (const indexed of [false, true]) {
      for (const payload of [
        '16,0,Default,,0,0,0,,',
        '2119,0,注释 - 1,,0,0,0,,{\\3c&H0A0BFF&\\an7\\pos(868,200)}【警告】检测到作弊',
        '16,0,Default,,0,0,0,,正文,含逗号',
      ]) {
        const reader = await open(emptyEventFixture(codec, payload, 0, indexed))
        const cues: SubtitleCue[] = []
        for await (const cue of reader.cues(1)) cues.push(cue)
        expect(cues).toEqual([{ start: 9.9, end: 11.4, text: '1,0,Test,,0,0,0,,你好,世界' }])
      }
    }
  },
)

it.each([
  ['S_TEXT/ASS', '16,0,Default,,0,0,0,,', undefined],
  ['S_TEXT/ASS', '16,0,Default,,0,0,0,,正文', undefined],
  ['S_TEXT/ASS', 'bad,0,Default,,0,0,0,,正文', 0],
  ['S_TEXT/ASS', 'broken', 0],
  ['S_TEXT/UTF8', '', 0],
] as const)('不忽略异常事件 %s %s %s', async (codec, payload, duration) => {
  const reader = await open(emptyEventFixture(codec, payload, duration))
  await expect(reader.cues(1).next()).rejects.toThrow('字幕块缺少有效时长')
})

// mkvmerge 常对文本字幕开 zlib；ContentEncodings 位于 CodecPrivate 之后，与真实样片顺序一致。
const raw = (number: number, payload: Uint8Array) =>
  e(0xA0, concat(e(0xA1, concat(new Uint8Array([0x80 | number, 0xFF, 0x9C, 0]), payload)), e(0x9B, uint(1500))))
const encoding = (compression: Uint8Array[], options: { scope?: number; extra?: Uint8Array[] } = {}) =>
  e(0x6240, concat(
    ...(options.scope === undefined ? [] : [e(0x5032, uint(options.scope))]),
    e(0x5034, concat(...compression)),
    ...(options.extra ?? []),
  ))
const encodedTrack = (encodings: Uint8Array[], codecPrivate = text(header), codec = 'S_TEXT/ASS') =>
  e(0xAE, concat(
    e(0xD7, uint(1)),
    e(0x83, uint(17)),
    e(0x86, text(codec)),
    e(0x63A2, codecPrivate),
    e(0x6D80, concat(...encodings)),
  ))
const encodedFixture = (trackEntry: Uint8Array, payload: Uint8Array, indexed = false) => {
  const info = e(0x1549A966, e(0x2AD7B1, uint(1000000)))
  const tracks = e(0x1654AE6B, trackEntry)
  const stamp = e(0xE7, uint(10000))
  const cluster = e(0x1F43B675, concat(stamp, raw(1, payload)))
  // 未索引的坏块：索引路径若退回全扫描会在这里失败。
  const unrelated = indexed
    ? e(0x1F43B675, concat(stamp, e(0xA3, new Uint8Array([0x81, 0, 0, 6]))))
    : new Uint8Array()
  const fixed = (n: number) => new Uint8Array([n >> 16, n >> 8, n])
  const index = (position: number) => e(0x1C53BB6B, e(0xBB, concat(
    e(0xB3, uint(9900)),
    e(0xB7, concat(e(0xF7, uint(1)), e(0xF1, fixed(position)), e(0xF0, fixed(stamp.length)))),
  )))
  const cues = indexed
    ? index(info.length + tracks.length + index(0).length + unrelated.length)
    : new Uint8Array()
  return e(0x18538067, concat(info, tracks, cues, unrelated, cluster))
}
const readAll = async (bytes: Uint8Array) => {
  const reader = await open(bytes)
  const cues: SubtitleCue[] = []
  for await (const cue of reader.cues(1)) cues.push(cue)
  return { reader, cues }
}
const event = '1,0,Test,,0,0,0,,压缩字幕,含逗号'

it('zlib 压缩轨（默认算法与范围）在扫描和索引路径都能还原文本', async () => {
  for (const indexed of [false, true]) {
    const { reader, cues } = await readAll(
      encodedFixture(encodedTrack([encoding([])]), deflateSync(text(event)), indexed),
    )
    expect(reader.tracks[0]).toMatchObject({ supported: true, header })
    expect(reader.tracks[0].unsupportedReason).toBeUndefined()
    expect(cues).toEqual([{ start: 9.9, end: 11.4, text: event }])
  }
})

it('头部剥离轨拼回公共前缀', async () => {
  const strip = encoding([e(0x4254, uint(3)), e(0x4255, text('1,0,Test'))])
  for (const indexed of [false, true]) {
    const { cues } = await readAll(
      encodedFixture(encodedTrack([strip]), text(',,0,0,0,,剥离'), indexed),
    )
    expect(cues.map((cue) => cue.text)).toEqual(['1,0,Test,,0,0,0,,剥离'])
  }
})

it('内容编码范围含 CodecPrivate 时解压头部，不含 Block 时块数据原样读取', async () => {
  const { reader, cues } = await readAll(
    encodedFixture(encodedTrack([encoding([], { scope: 2 })], deflateSync(text(header))), text(event)),
  )
  expect(reader.tracks[0].header).toBe(header)
  expect(cues.map((cue) => cue.text)).toEqual([event])
})

it.each([
  ['加密', [encoding([], { extra: [e(0x5035, e(0x47E1, uint(5)))] })], '加密'],
  ['bzlib', [encoding([e(0x4254, uint(1))])], '压缩算法'],
  ['多层编码', [encoding([]), encoding([])], '多层'],
] as const)('%s 字幕轨仍判为不支持并给出具体原因', async (_, encodings, reason) => {
  const reader = await open(encodedFixture(encodedTrack([...encodings]), text(event)))
  expect(reader.tracks[0]).toMatchObject({ supported: false, header: '' })
  expect(reader.tracks[0].unsupportedReason).toContain(reason)
  await expect(reader.cues(1).next()).rejects.toThrow(reason)
})

it('压缩的未接入图片字幕仍提示图片字幕', async () => {
  const reader = await open(
    encodedFixture(encodedTrack([encoding([])], new Uint8Array([1, 2]), 'S_VOBSUB'), text(event)),
  )
  expect(reader.tracks[0]).toMatchObject({ supported: false, unsupportedCode: 'bitmap_codec' })
  expect(reader.tracks[0].unsupportedReason).toContain('图片字幕')
})

it('损坏的 zlib 数据和超预算解压结果报错，不产出半条字幕', async () => {
  // 索引路径解压失败会按既有策略退回全扫描，因此只需在扫描路径断言错误。
  const track = encodedTrack([encoding([])])
  const broken = await open(encodedFixture(track, text('not zlib')))
  await expect(broken.cues(1).next()).rejects.toThrow('解压失败')
  const bomb = await open(encodedFixture(track, deflateSync(new Uint8Array(5 * 1024 * 1024))))
  await expect(bomb.cues(1).next()).rejects.toThrow('预算')
})

const reasonOf = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    return getSubtitleFailureReason(error)
  }
  throw new Error('预期失败')
}

it('不支持的轨道带稳定 unsupportedCode', async () => {
  const codes = async (encodings: Uint8Array[], codec = 'S_TEXT/ASS') =>
    (await open(encodedFixture(encodedTrack(encodings, text(header), codec), text(event)))).tracks[0]
      .unsupportedCode
  expect(await codes([encoding([])], 'S_VOBSUB')).toBe('bitmap_codec')
  expect(await codes([encoding([])], 'S_TEXT/WEBVTT')).toBe('codec')
  expect(await codes([encoding([])], 'S_HDMV/PGS')).toBeUndefined()
  expect(await codes([encoding([], { extra: [e(0x5035, new Uint8Array())] })])).toBe('encrypted')
  expect(await codes([encoding([e(0x4254, uint(2))])])).toBe('compression_algo')
  expect(await codes([encoding([]), encoding([])])).toBe('multi_encoding')
  expect(await codes([encoding([])])).toBeUndefined()
})

it('逃出的解析错误带稳定原因码', async () => {
  const track = encodedTrack([encoding([])])
  const reader = await open(encodedFixture(track, text('not zlib')))
  expect(await reasonOf(reader.cues(1).next())).toBe('decompress_failed')
  expect(await reasonOf(reader.cues(9).next())).toBe('track_missing')
  const pgs = await open()
  expect(await reasonOf(pgs.cues(3).next())).toBe('unsupported_format')
  const badText = await open(encodedFixture(track, deflateSync(new Uint8Array([0xFF, 0xFE]))))
  expect(await reasonOf(badText.cues(1).next())).toBe('text_encoding')
  const missingDuration = await open(emptyEventFixture('S_TEXT/ASS', '16,0,Default,,0,0,0,,'))
  expect(await reasonOf(missingDuration.cues(1).next())).toBe('block_invalid')
  // 同一原因下的不同抛出点用 detail 区分，线上据此定位
  await expect(missingDuration.cues(1).next()).rejects.toMatchObject({ detail: 'missing_duration' })
  expect(await reasonOf(MatroskaSubtitles.open({ size: 4, read: async () => new Uint8Array(4) }))).toBe('container_invalid')
  expect(await reasonOf(Promise.resolve().then(() => assDialogue({ start: 0, end: 1, text: 'x' }, 'S_TEXT/ASS')))).toBe('event_invalid')
})

it('远程大索引复用探测前缀，一次补齐剩余数据，索引末尾的字幕也能定位', async () => {
  const info = e(0x1549A966, e(0x2AD7B1, uint(1000000)))
  const tracks = e(0x1654AE6B, track(1, 'S_TEXT/UTF8'))
  const point = (time: number) =>
    e(
      0xBB,
      concat(
        e(0xB3, uint(time)),
        e(0xB7, concat(e(0xF7, uint(1)), e(0xF1, uint(123)), e(0xF0, uint(42)))),
      ),
    )
  const padding = e(0xEC, new Uint8Array(12000))
  const body = concat(
    point(1000),
    ...Array.from<Uint8Array>({ length: 15 }).fill(padding),
    point(4817150),
  )
  const index = new Uint8Array([
    0x1C,
    0x53,
    0xBB,
    0x6B,
    0x20 | (body.length >> 16),
    body.length >> 8,
    body.length,
  ])
  const bytes = concat(e(0x18538067, concat(info, tracks), true), index, body, padding)
  const reads: [number, number][] = []
  const reader = await MatroskaSubtitles.open(
    {
      size: bytes.length,
      read: async (start, end) => {
        reads.push([start, end])
        return bytes.slice(start, end)
      },
    },
    undefined,
    65536,
  )
  reads.length = 0
  const positions = await reader.cueIndex(1, undefined, { remote: true })
  expect(positions).toHaveLength(2)
  expect(positions?.[1].time).toBeCloseTo(4817.15)
  expect(reads).toHaveLength(2)
  expect(reads[1]).toEqual([reads[0][1], bytes.length - padding.length])
})

it('目录探测复用首个读取窗口，仅跳过具有有效 ftyp 的媒体', async () => {
  const ebml = e(0x1A45DFA3, new Uint8Array())
  const valid = concat(ebml, e(0xEC, uint(0)), fixture())
  for (const bytes of [
    valid,
    Buffer.from('000000146674797069736f6d0000000069736f6d', 'hex'),
    Buffer.from('000000016674797000000000000000187174202000000000', 'hex'),
  ]) {
    let reads = 0
    const reader = await MatroskaSubtitles.openCatalog({
      size: bytes.length,
      read: async (start, end) => {
        reads++
        return bytes.subarray(start, end)
      },
    })
    expect(reads).toBe(1)
    if (bytes === valid) expect(reader?.tracks).toHaveLength(3)
    else expect(reader).toBeNull()
  }
})

it('非法填充和不完整的 ftyp 保留错误和绝对偏移，不搜索伪 Segment', async () => {
  for (const bytes of [
    concat(e(0x1A45DFA3, new Uint8Array()), uint(0), fixture()),
    Buffer.from('000000406674797069736f6d00000000', 'hex'),
    new Uint8Array(4),
  ]) {
    await expect(
      MatroskaSubtitles.openCatalog({
        size: bytes.length,
        read: async (start, end) => bytes.subarray(start, end),
      }),
    ).rejects.toMatchObject({
      reason: 'container_invalid',
      container: {
        format: bytes[0] ? 'ebml' : 'unknown',
        header: Buffer.from(bytes.subarray(0, 8)).toString('hex'),
        elementOffset: bytes[0] ? 5 : 0,
        firstByte: 0,
      },
    })
  }
})
