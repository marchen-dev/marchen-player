import { sampleHost } from '@renderer/services/sample/embed'
import { ClickToComponent } from 'click-to-react-component'
import ReactDOM from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'

import { db } from './database/db'
import { initializeApp } from './initialize'
import { initializeI18n } from './initialize/i18n'
import { showResetNoticeIfNeeded } from './lib/ns'
import { reactRouter } from './router'
import { writeRendererSnapshot } from './services/telemetry/diagnostic-snapshot'
import { reportOperationalError } from './services/telemetry/operational-errors'
import { createReactRootErrorHandlers } from './services/telemetry/react-errors'
import { installStableRouterTracing } from './services/telemetry/sentry/router-tracing'
import { startTranslationPreload } from './services/translation/preload'
import './styles/main.css'

/** 挂载前确定界面语言，首屏直接用正确的语言渲染 */
export const prepareLanguage = initializeI18n

export const mountRenderer = () => {
  initializeApp()
  writeRendererSnapshot()
  installStableRouterTracing(reactRouter)

  const root = ReactDOM.createRoot(
    document.querySelector('#root') as HTMLElement,
    createReactRootErrorHandlers(),
  )

  root.render(
    <>
      <RouterProvider router={reactRouter} />
      <ClickToComponent />
    </>,
  )

  // Web 重置应用后刷新回来，补上「重置成功」的提示
  if (sampleHost) return
  showResetNoticeIfNeeded()

  // 界面语言有对应的翻译模型时，在空闲时预下载翻译资源；不影响首屏
  startTranslationPreload()

  // 桌面端提前打开数据库，让首次索引升级在空闲时进行，避免阻塞页面挂载。
  if (window.electron) {
    requestIdleCallback(() => {
      if (!db.isOpen())
        void db
          .open()
          .catch((error) => reportOperationalError('player', 'library.open_database', error, true))
    })
  }
}
