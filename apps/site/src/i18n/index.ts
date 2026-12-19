import { createContext, use } from 'react'
import en from './en'
import zhCN from './zh-CN'

/**
 * 官网多语言：只有两种语言、文案量小，用一个类型化的字典加 React Context，
 * 不引入整份应用文案和 i18next。预渲染时按路径（`/`、`/en/`）各生成一份页面。
 */
export type SiteLanguage = 'zh-CN' | 'en'

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> }
export type SiteMessages = Widen<typeof zhCN>

export const SITE_LANGUAGES: readonly SiteLanguage[] = ['zh-CN', 'en']
export const MESSAGES: Record<SiteLanguage, SiteMessages> = { 'zh-CN': zhCN, en }

/** 每种语言的页面路径 */
export const LANGUAGE_PATHS: Record<SiteLanguage, string> = { 'zh-CN': '/', en: '/en/' }

export const languageFromPath = (pathname: string): SiteLanguage =>
  pathname === '/en' || pathname.startsWith('/en/') ? 'en' : 'zh-CN'

/** 具名占位符替换：`format('下载 {os} 版', { os: 'macOS' })` */
export const format = (template: string, values: Record<string, string>) =>
  template.replace(/\{(\w+)\}/g, (match, key: string) => values[key] ?? match)

interface SiteI18n {
  language: SiteLanguage
  messages: SiteMessages
}

export const I18nContext = createContext<SiteI18n>({ language: 'zh-CN', messages: zhCN })

export const useI18n = () => use(I18nContext)
