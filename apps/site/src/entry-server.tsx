import type { SiteLanguage } from './i18n'
import { renderToString } from 'react-dom/server'
import { App } from './App'

export { LANGUAGE_PATHS, MESSAGES, SITE_LANGUAGES } from './i18n'

/** 预渲染入口：scripts/build.mjs 按语言调用，把结果写进对应路径的 index.html */
// eslint-disable-next-line react-refresh/only-export-components -- 构建期入口，不参与热更新
export const render = (language: SiteLanguage) => renderToString(<App language={language} />)
