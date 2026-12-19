import { createRoot, hydrateRoot } from 'react-dom/client'
import { App } from './App'
import { languageFromPath } from './i18n'
import { setRendererLanguage } from './shims/renderer-i18n'
import { initializeSiteTelemetry } from './telemetry'
import './styles.css'

// 官网没有路由，语言只由页面路径决定（`/` 或 `/en/`）
const language = languageFromPath(window.location.pathname)
setRendererLanguage(language)
void initializeSiteTelemetry(language)

const container = document.getElementById('root')!
// 正式构建是预渲染好的页面，水合即可；开发服务器没有预渲染，直接挂载
if (container.firstElementChild) hydrateRoot(container, <App language={language} />)
else createRoot(container).render(<App language={language} />)
