import { join } from 'node:path'

import { is } from '@electron-toolkit/utils'
import { writeLog } from '@main/lib/diagnostic-log'
import { fileOpenRequests } from '@main/lib/file-open-requests'
import { monitorRenderer } from '@main/telemetry/renderer-anr'
import { app, BrowserWindow, nativeTheme, shell } from 'electron'

import { getIconPath } from '../lib/icon'
import { attachSmokeTest } from '../lib/smoke-test'
import { getRendererHandlers } from './setting'

const { platform } = process

const isDev = process.env.NODE_ENV === 'development'

const windows = {
  mainWindow: null as BrowserWindow | null,
}

globalThis.windows = windows
export default function createWindow() {
  // Create the browser window.
  const baseWindowsConfig: Electron.BrowserWindowConstructorOptions = {
    width: 1400,
    height: 900,
    minWidth: 800, // 设置最小宽度
    minHeight: 650, // 设置最小高度
    show: false,
    // 窗口首帧底色，与渲染端 shadcn.css 的 background token 保持一致，避免启动闪色
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#111113' : '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.mjs'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      // 切换桌面仍持续播放；Canvas 的音频排程不能被后台计时器节流。
      backgroundThrottling: false,
    },
  }
  switch (platform) {
    case 'darwin': {
      Object.assign(baseWindowsConfig, {
        trafficLightPosition: {
          x: 8,
          y: 12,
        },
        titleBarStyle: 'hiddenInset',
      } as Electron.BrowserWindowConstructorOptions)
      break
    }
    case 'win32': {
      Object.assign(baseWindowsConfig, {
        titleBarStyle: 'hidden',
        backgroundMaterial: 'mica',
        icon: getIconPath(),
      } as Electron.BrowserWindowConstructorOptions)
      break
    }
    default: {
      // Linux 使用系统原生标题栏。X11 下窗口图标取自这里；Wayland 下由合成器按
      // .desktop 匹配，依赖 electron-builder 生成的 StartupWMClass 与 executableName 一致。
      Object.assign(baseWindowsConfig, {
        icon: getIconPath(),
      } as Electron.BrowserWindowConstructorOptions)
    }
  }

  windows.mainWindow = new BrowserWindow(baseWindowsConfig)

  const { mainWindow } = windows
  mainWindow.webContents.userAgent = `MarchenPlayer/${app.getVersion()}`
  initializeListeningEvent(mainWindow)
  monitorRenderer(mainWindow)
  attachSmokeTest(mainWindow)

  // HMR for renderer base on electron-vite cli.
  // Load the remote URL for development or the local html file for production.
  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    mainWindow.loadURL('marchen://app/index.html')
  }
  return mainWindow
}

export const getMainWindow = () => {
  const window = windows.mainWindow
  return window && !window.isDestroyed() ? window : null
}

const initializeListeningEvent = (mainWindow: BrowserWindow) => {
  mainWindow.webContents.on('did-start-navigation', (details) => {
    fileOpenRequests.navigationStarted(details)
  })
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    fileOpenRequests.rendererUnavailable()
    writeLog({
      lv: 'error',
      cat: 'window',
      msg: 'render_process_gone',
      data: { reason: details.reason, exitCode: details.exitCode },
    })
  })
  mainWindow.webContents.on(
    'did-fail-load',
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame) return
      writeLog({
        lv: 'error',
        cat: 'window',
        msg: 'did_fail_load',
        data: { errorCode, errorDescription, url: validatedURL },
      })
    },
  )
  mainWindow.on('unresponsive', () => {
    writeLog({ lv: 'warn', cat: 'window', msg: 'window_unresponsive' })
  })
  mainWindow.on('responsive', () => {
    writeLog({ lv: 'info', cat: 'window', msg: 'window_responsive' })
  })
  mainWindow.on('closed', () => {
    if (windows.mainWindow !== mainWindow) return
    windows.mainWindow = null
    fileOpenRequests.rendererUnavailable()
  })

  mainWindow.on('ready-to-show', () => {
    isDev ? mainWindow.showInactive() : mainWindow.show()
  })

  mainWindow.on('enter-full-screen', () => {
    // 原生绿灯和播放器按钮都能进入全屏，不能依赖 renderer 更新后才恢复系统按钮。
    if (process.platform === 'darwin') mainWindow.setWindowButtonVisibility(true)
    getRendererHandlers()?.windowAction.send('enter-full-screen')
  })

  mainWindow.on('leave-full-screen', () => {
    getRendererHandlers()?.windowAction.send('leave-full-screen')
  })

  mainWindow.on('maximize', () => {
    getRendererHandlers()?.windowAction.send('maximize')
  })

  mainWindow.on('unmaximize', () => {
    getRendererHandlers()?.windowAction.send('unmaximize')
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })
}
