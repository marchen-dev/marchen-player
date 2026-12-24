import { scan } from 'react-scan'

import { isDev } from '../lib/env'
import { initializeDayjs } from './date'

export const initializeApp = () => {
  initializeDayjs()

  // 打字不改变输入方式，鼠标、触摸或触控笔按下时退出 Tab 导航。
  window.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Tab') document.documentElement.toggleAttribute('data-tab-focus', true)
    },
    true,
  )
  window.addEventListener(
    'pointerdown',
    () => {
      document.documentElement.removeAttribute('data-tab-focus')
    },
    true,
  )

  if (isDev) {
    scan({
      enabled: false,
      log: true, // logs render info to console (default: false)
      showToolbar: false,
    })
  }
}
