/**
 * 替换播放器的 `@renderer/lib/i18n`：弹幕渲染器和悬停工具条只用到 `t` 与 `CONTENT_LANG`。
 *
 * 只收录 danmaku 命名空间（工具条上的「复制 / 屏蔽 / 原文」等），不引入整份应用文案；
 * 语言由官网在渲染时通过 setRendererLanguage 设置，与页面语言一致。
 */
import type { Translate } from '@marchen-dev/i18n'
import type { SiteLanguage } from '../i18n'
import en from '../../../../packages/i18n/src/locales/en/danmaku'
import zhCN from '../../../../packages/i18n/src/locales/zh-CN/danmaku'

export const CONTENT_LANG = 'zh-CN'

const MESSAGES: Record<SiteLanguage, unknown> = { 'zh-CN': zhCN, en }
let language: SiteLanguage = 'zh-CN'

export function setRendererLanguage(next: SiteLanguage) {
  language = next
}

const lookup = (messages: unknown, path: string): string | undefined => {
  let node = messages
  for (const part of path.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = (node as Record<string, unknown>)[part]
  }
  return typeof node === 'string' ? node : undefined
}

const translate = (key: string): string => {
  const path = key.startsWith('danmaku:') ? key.slice('danmaku:'.length) : key
  return lookup(MESSAGES[language], path) ?? lookup(MESSAGES['zh-CN'], path) ?? key
}

export const t = translate as unknown as Translate
