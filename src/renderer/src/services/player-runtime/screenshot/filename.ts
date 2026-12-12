import type { ScreenshotMeta } from './types'

/**
 * 截图的默认文件名：`番剧名 - 剧集 - 时.分.秒.毫秒.png`；未匹配到番剧时用视频文件名代替标题部分。
 *
 * 三个平台用同一套规则，保证同一张截图在不同系统上得到相同的文件名：
 * - Windows / macOS 不允许的字符替换为外观相近的全角字符，标题仍可辨认；
 * - 去掉控制字符，去掉结尾的空格与句点（Windows 会静默去掉，导致与预期不符）；
 * - 避开 Windows 保留名（CON、NUL、COM1 等）；
 * - 标题部分限制长度，避免整条路径超出 Windows 260 字符的传统上限。
 */

/* eslint-disable marchen/no-hardcoded-ui-text -- 文件名非法字符到全角字符的映射，不是界面文字 */
const FULLWIDTH: Record<string, string> = {
  '\\': '＼',
  '/': '／',
  ':': '：',
  '*': '＊',
  '?': '？',
  '"': '＂',
  '<': '＜',
  '>': '＞',
  '|': '｜',
}
/* eslint-enable marchen/no-hardcoded-ui-text */

/** 标题部分（不含时间戳与扩展名）的最大字符数 */
const MAX_TITLE_LENGTH = 80

const RESERVED_NAMES = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i

/** 清理单段文字，使其可以安全地用于文件名 */
export function sanitizeFileNamePart(value: string): string {
  return (
    value
      // eslint-disable-next-line no-control-regex -- 文件名中不允许出现控制字符
      .replace(/[\u0000-\u001F\u007F]/g, '')
      .replace(/[\\/:*?"<>|]/g, (character) => FULLWIDTH[character])
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** 秒 → `时.分.秒.毫秒`，各段补零，便于按文件名排序 */
export function formatScreenshotTime(seconds: number): string {
  const totalMs = Math.max(0, Math.round((Number.isFinite(seconds) ? seconds : 0) * 1000))
  const hours = Math.floor(totalMs / 3_600_000)
  const minutes = Math.floor((totalMs % 3_600_000) / 60_000)
  const secs = Math.floor((totalMs % 60_000) / 1000)
  const ms = totalMs % 1000
  const pad = (value: number, length = 2) => String(value).padStart(length, '0')
  return `${pad(hours)}.${pad(minutes)}.${pad(secs)}.${pad(ms, 3)}`
}

/** 去掉文件名的扩展名（只去最后一段，且扩展名不超过 5 个字符） */
const stripExtension = (name: string) => name.replace(/\.[^./\\]{1,5}$/, '')

/** 按 Unicode 码点截断，避免把代理对截成半个字符 */
const truncate = (value: string, length: number) => {
  const characters = [...value]
  return characters.length > length ? characters.slice(0, length).join('').trim() : value
}

export function screenshotFileName(meta: ScreenshotMeta): string {
  const parts = meta.animeTitle
    ? [meta.animeTitle, meta.episodeTitle ?? '']
    : [stripExtension(meta.fileName)]
  let title = truncate(
    parts
      .map(sanitizeFileNamePart)
      .filter(Boolean)
      .join(' - '),
    MAX_TITLE_LENGTH,
  ).replace(/[. ]+$/, '')
  if (!title) title = 'Marchen'
  if (RESERVED_NAMES.test(title)) title = `${title}_`
  return `${title} - ${formatScreenshotTime(meta.time)}.png`
}
