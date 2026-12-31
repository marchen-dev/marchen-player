import type { SubtitleCue } from './matroska'
import { assHeader, assTime, inlineText } from '@marchen-dev/player/subtitles'
import { SubtitleError } from '@marchen-dev/shared/media'
import { t } from '@renderer/lib/i18n'

interface TextCue extends SubtitleCue {
  // Matroska 的 S_TEXT/UTF8 直接传入原始事件，按 SRT 处理。
  format?: 'srt' | 'vtt'
}

export interface TextSubtitleDocument {
  cues: TextCue[]
  warnings: string[]
}

/** 输入预算与渲染预算分开，避免大文件在拆分字符串时无界分配。 */
const MAX_TEXT_LENGTH = 8 * 1024 * 1024
export function parseTextSubtitles(input: string, format: 'srt' | 'vtt'): TextSubtitleDocument {
  if (input.length > MAX_TEXT_LENGTH) throw new SubtitleError('too_large', '字幕超过 8 Mi 字符预算')
  const source = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim()
  if (format === 'vtt' && !/^WEBVTT(?:\s|$)/.test(source))
    throw new SubtitleError('vtt_header', 'WebVTT 文件头无效')
  const blocks = source.split(/\n[ \t]*\n/)
  const cues: TextCue[] = []
  const warnings = new Set<string>()
  // 网上流传的字幕常有个别损坏块，跳过坏块而不是整份拒绝，只有一条都解析不出来时才失败。
  let skipped = 0
  for (let index = format === 'vtt' ? 1 : 0; index < blocks.length; index++) {
    const block = blocks[index]
    if (/^NOTE(?:\s|$)/.test(block) && format === 'vtt') continue
    if (/^(?:STYLE|REGION)(?:\s|$)/.test(block) && format === 'vtt') {
      warnings.add(t('player:subtitle.warning.vttRegions'))
      continue
    }
    const lines = block.split('\n')
    const timingIndex = lines[0].includes('-->') ? 0 : 1
    const match = lines[timingIndex]?.trim().match(/^(\S+)\s+-->\s+(\S+)(?:[ \t]+(\S.*))?$/)
    const start = match ? timestamp(match[1], format) : undefined
    const end = match ? timestamp(match[2], format) : undefined
    if (start === undefined || end === undefined || end <= start) {
      skipped++
      continue
    }
    if (match?.[3]) warnings.add(t('player:subtitle.warning.positioning'))
    const text = lines.slice(timingIndex + 1).join('\n')
    if (!text) continue
    if (/<(?:c[. >]|v[ >]|lang[ >]|ruby[ >]|rt[ >]|\d\d:)/i.test(text))
      warnings.add(t('player:subtitle.warning.vttMarkup'))
    cues.push({ start, end, text, format })
  }
  if (!cues.length) {
    // 有坏块却没有任何可用字幕，多半是时间戳格式不认识，区分于真正的空文件。
    if (skipped) throw new SubtitleError('timestamp_invalid', '字幕时间格式无效')
    throw new SubtitleError('empty', '没有可显示的字幕事件')
  }
  if (skipped) warnings.add(t('player:subtitle.warning.skippedCues', { total: skipped }))
  return { cues, warnings: [...warnings] }
}

/**
 * 宽松接受常见的非标准时间戳：一位小时数、`,` 与 `.` 混用、不足三位的毫秒。
 * 毫秒按小数理解（`,5` 为 500ms），与多数播放器一致；SRT 仍要求小时位，VTT 小时可省略。
 */
const SRT_TIMESTAMP = /^(\d+):(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/
const VTT_TIMESTAMP = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})$/

function timestamp(value: string, format: 'srt' | 'vtt'): number | undefined {
  const match = value.match(format === 'srt' ? SRT_TIMESTAMP : VTT_TIMESTAMP)
  if (!match || Number(match[2]) >= 60 || Number(match[3]) >= 60) return undefined
  const seconds =
    Number(match[1] ?? 0) * 3600 +
    Number(match[2]) * 60 +
    Number(match[3]) +
    Number(`0.${match[4]}`)
  return Number.isFinite(seconds) ? seconds : undefined
}

/** 转换时写入的 Arial 是占位值，不应据此加载用户系统字体。 */
export const isConvertedTextSubtitle = (content: string) => content.startsWith(assHeader)

// 只提取首行开头的九宫格定位，允许它被基本样式包裹。其余 ASS 指令仍按正文转义。
const alignmentPrefix = /^[ \t]*((?:<[biu]>[ \t]*)*)\{\\an([1-9])\}/gim

function renderTextCue(cue: TextCue) {
  const text = cue.text.replace(/\r\n?/g, '\n')
  if (cue.format === 'vtt' || !text.includes('{')) return inlineText(text)

  // 同一事件只有一个对齐位置，有些文件会在每行重复标注。
  let position: string | undefined
  const body = text.replace(
    alignmentPrefix,
    (tag, styles: string, value: string, offset: number) => {
      if (offset === 0) position = value
      return value === position ? styles : tag
    },
  )
  if (!position) return inlineText(text)
  const content = body.replace(/^[ \t]*\n/, '')
  return `{\\an${position}}${inlineText(content)}`
}

export function textSubtitlesToAss(cues: readonly TextCue[]) {
  let size = 0
  const lines = cues.map((cue) => {
    if (!Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.end <= cue.start)
      throw new SubtitleError('timestamp_invalid', '字幕事件时间无效')
    size += cue.text.length
    if (size > MAX_TEXT_LENGTH) throw new SubtitleError('too_large', '字幕超过文本预算')
    return `Dialogue: 0,${assTime(cue.start)},${assTime(cue.end)},Default,,0,0,0,,${renderTextCue(cue)}`
  })
  return assHeader + lines.join('\n')
}
