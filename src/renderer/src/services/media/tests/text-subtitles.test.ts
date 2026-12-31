import { SubtitleError } from '@marchen-dev/shared/media'
import { expect, it } from 'vitest'
import { parseTextSubtitles, textSubtitlesToAss } from '../subtitles/text'

it('sRT 和 VTT 转换为 ASS 时使用 1080p 下的默认字号和描边', () => {
  const ass = textSubtitlesToAss([{ start: 0, end: 1, text: '字幕' }])
  expect(ass).toContain('PlayResY: 1080')
  const style = ass.split('\nStyle: ')[1].split('\n')[0].split(',')
  expect(style[2]).toBe('80') // Fontsize
  expect(style[16]).toBe('3') // Outline
})

it('sRT 保留多行中文、逗号、基本装饰和非零时间', () => {
  const doc = parseTextSubtitles(
    '\uFEFF1\r\n00:00:05,125 --> 00:00:07,500\r\n<b>你好,世界</b>\r\n第二行 &amp; 文本\r\n',
    'srt',
  )
  expect(doc.cues[0]).toMatchObject({ start: 5.125, end: 7.5 })
  expect(textSubtitlesToAss(doc.cues)).toContain('{\\b1}你好,世界{\\b0}\\N第二行 & 文本')
})
it('vTT 支持短时间戳、标识与注释，报告不能保留的布局', () => {
  const doc = parseTextSubtitles(
    'WEBVTT\n\nNOTE 注释\n不显示\n\nSTYLE\n::cue { color: red }\n\n标识\n00:05.000 --> 00:07.000 align:start\n<i>文本</i>',
    'vtt',
  )
  expect(doc.cues).toHaveLength(1)
  expect(doc.cues[0].start).toBe(5)
  expect(doc.warnings).toHaveLength(2)
})
it('拒绝损坏时间，不悄悄产生空轨或倒退时长', () => {
  expect(() => parseTextSubtitles('1\n00:70:00,000 --> 00:71:00,000\n坏时间', 'srt')).toThrow()
  expect(() => parseTextSubtitles('WEBVTT\n\n00:05.000 --> 00:04.000\n倒退', 'vtt')).toThrow()
  expect(() => parseTextSubtitles('WEBVTT\n\n', 'vtt')).toThrow()
})
it('sRT 接受一位小时、点号分隔与不足三位的毫秒', () => {
  const doc = parseTextSubtitles(
    '1\n0:00:01.5 --> 0:00:02,25 \n短格式\n\n2\n00:00:03,000 --> 00:00:04.000\n混用分隔',
    'srt',
  )
  expect(doc.cues.map(({ start, end }) => [start, end])).toEqual([
    [1.5, 2.25],
    [3, 4],
  ])
  expect(doc.warnings).toEqual([])
})
it('跳过坏块并记录 warning，而不是整份失败', () => {
  const doc = parseTextSubtitles(
    '1\n00:00:01,000 --> 00:00:02,000\n正常\n\n2\nxx --> yy\n坏时间\n\n3\n00:00:05,000 --> 00:00:05,000\n零时长\n\n4\n00:00:06,000 --> 00:00:07,000\n正常二',
    'srt',
  )
  expect(doc.cues.map((cue) => cue.text)).toEqual(['正常', '正常二'])
  expect(doc.warnings).toEqual(['已跳过 2 条时间格式无效的字幕'])
})
it('失败时携带稳定原因', () => {
  const reason = (run: () => unknown) => {
    try {
      run()
    } catch (error) {
      return error instanceof SubtitleError ? error.reason : 'not-subtitle-error'
    }
    return 'not-thrown'
  }
  expect(reason(() => parseTextSubtitles('1\n00:70:00,000 --> 00:71:00,000\n坏时间', 'srt'))).toBe(
    'timestamp_invalid',
  )
  expect(reason(() => parseTextSubtitles('00:01.000 --> 00:02.000\n缺头', 'vtt'))).toBe(
    'vtt_header',
  )
  expect(reason(() => parseTextSubtitles('WEBVTT\n\n', 'vtt'))).toBe('empty')
  expect(reason(() => parseTextSubtitles('x'.repeat(8 * 1024 * 1024 + 1), 'srt'))).toBe('too_large')
})

it('识别 SRT 开头的九宫格定位对当前事件生效，保留样式和换行', () => {
  for (let n = 1; n <= 9; n++) {
    const tag = `{\\an${n}}`
    const doc = parseTextSubtitles(
      `1\n00:00:01,000 --> 00:00:03,000\n  ${
        tag
      }<i>上</i>\n下\n\n2\n00:00:03,000 --> 00:00:04,000\n普通`,
      'srt',
    )
    expect(textSubtitlesToAss(doc.cues)).toContain(`,,${tag}{\\i1}上{\\i0}\\N下\n`)
    expect(textSubtitlesToAss(doc.cues)).toMatch(/,,普通$/)
  }
})

it('不执行 VTT 中的定位、正文中的标签或其他 ASS 指令', () => {
  const timing = '00:00:01,000 --> 00:00:03,000\n'
  const vtt = parseTextSubtitles(`WEBVTT\n\n${timing}{\\an8}文本`, 'vtt')
  expect(textSubtitlesToAss(vtt.cues)).not.toContain('{\\an8}')
  for (const text of ['中{\\an8}文', '{\\an0}文', '{\\an8\\pos(1,2)}文', '{\\an8}{\\fs500}文']) {
    const doc = parseTextSubtitles(timing + text, 'srt')
    expect(textSubtitlesToAss(doc.cues).split(',,').at(-1)).toMatch(/^(?:\{\\an8\})?中?\\\{/)
  }
})

it('样式包裹的定位标签和多行重复定位只生成一次对齐指令', () => {
  const doc = parseTextSubtitles(
    '00:00:01,000 --> 00:00:03,000\n<i><b>{\\an8}第一行</b></i>\n<u>{\\an8}第二行</u>',
    'srt',
  )
  expect(textSubtitlesToAss(doc.cues)).toContain(
    ',,{\\an8}{\\i1}{\\b1}第一行{\\b0}{\\i0}\\N{\\u1}第二行{\\u0}',
  )
})

it('内嵌 UTF8 字幕保留对齐并消除定位标签独占一行时的空行', () => {
  const ass = textSubtitlesToAss([{ start: 1, end: 2, text: '{\\an8}\r\n第一行\r\n第二行' }])
  expect(ass).toContain(',,{\\an8}第一行\\N第二行')
})
