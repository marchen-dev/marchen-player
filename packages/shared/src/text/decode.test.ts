import { expect, it } from 'vitest'
import { decodeImportedText } from './decode'

const text = '[Events]\r\nDialogue: 你好🌙'

it('按 BOM 或标记字节分布解码大小端 UTF-16，保留换行、汉字和代理对', async () => {
  for (const bom of ['', '\uFEFF']) {
    const bytes = Buffer.from(bom + text, 'utf16le')
    const method = bom ? 'bom' : 'utf16_pattern'
    expect(await decodeImportedText(bytes, 'subtitle')).toEqual({
      text,
      encoding: 'utf-16le',
      method,
      confidence: null,
    })
    expect(await decodeImportedText(bytes.swap16(), 'subtitle')).toEqual({
      text,
      encoding: 'utf-16be',
      method,
      confidence: null,
    })
  }
})

it('兼容带或不带 BOM 的 UTF-8 和空文件', async () => {
  for (const prefix of ['', '\uFEFF']) {
    expect(await decodeImportedText(Buffer.from(prefix + text), 'subtitle')).toMatchObject({
      text,
      method: prefix ? 'bom' : 'utf8',
    })
  }
  expect((await decodeImportedText(new Uint8Array(), 'subtitle')).text).toBe('')
})

it('仅 XML 采用编码声明，忽略未知声明，BOM 优先', async () => {
  const header = '<?xml version="1.0" encoding="GB2312"?><i>'
  const xml = Buffer.concat([
    Buffer.from(header),
    Buffer.from('d6d0cec4', 'hex'),
    Buffer.from('</i>'),
  ])
  expect(await decodeImportedText(xml, 'xml')).toMatchObject({
    method: 'xml',
    text: `${header  }中文</i>`,
  })
  expect(
    (await decodeImportedText(Buffer.from(`\uFEFF${  header  }中文</i>`), 'xml')).method,
  ).toBe('bom')
  expect(
    (await decodeImportedText(Buffer.from(header.replace('GB2312', 'unknown')), 'xml')).method,
  ).toBe('utf8')
  expect((await decodeImportedText(Buffer.from(header), 'json')).method).toBe('utf8')
})
it.each([
  [
    'gbk',
    '今天的天气真好，我们一起去公园散步吧。',
    'bdf1ccecb5c4ccecc6f8d5e6bac3a3acced2c3c7d2bbc6f0c8a5b9abd4b0c9a2b2bdb0c9a1a3',
  ],
  [
    'gb18030',
    '这是一个中文字幕测试，今天的天气真不错！🌙',
    'd5e2cac7d2bbb8f6d6d0cec4d7d6c4bbb2e2cad4a3acbdf1ccecb5c4ccecc6f8d5e6b2bbb4eda3a19439b233',
  ],
  [
    'big5',
    '這是一段繁體中文字幕，今天的天氣真好。',
    'b36fac4fa440ac71c163c5e9a4a4a4e5a672b9f5a141a4b5a4d1aabaa4d1aef0af75a66ea143',
  ],
  [
    'shift_jis',
    'これは日本語の字幕です。今日はいい天気ですね。',
    '82b182ea82cd93fa967b8cea82cc8e9a968b82c582b781428da193fa82cd82a282a293568b4382c582b782cb8142',
  ],
  [
    'euc_kr',
    '오늘 날씨가 정말 좋네요. 한국어 자막입니다.',
    'bfc0b4c320b3afbebeb0a120c1a4b8bb20c1c1b3d7bfe42e20c7d1b1b9beee20c0dab8b7c0d4b4cfb4d92e',
  ],
  [
    'cp1252',
    'Le café est déjà fermé, où êtes-vous ?',
    '4c6520636166e9206573742064e96ae0206665726de92c206ff920ea7465732d766f7573203f',
  ],
])('识别 %s 的 ASS 和 SRT 台词', async (_, line, hex) => {
  for (const prefix of [
    '[Events]\r\nDialogue: 0,0:00:01.00,0:00:02.00,Default,,0,0,0,,',
    '1\n00:00:01,000 --> 00:00:02,000\n',
  ]) {
    const bytes = Buffer.concat([Buffer.from(prefix), Buffer.from(hex, 'hex')])
    expect(await decodeImportedText(bytes, 'subtitle')).toMatchObject({
      text: prefix + line,
      method: 'detector',
    })
  }
})

it('损坏的 UTF-8 BOM 文件按原编码容错，不猜测其他编码', async () => {
  const bytes = Buffer.from('efbbbf61ff', 'hex')
  expect(await decodeImportedText(bytes, 'subtitle')).toMatchObject({
    text: 'a\uFFFD',
    method: 'fallback',
    encoding: 'utf-8',
  })
})
