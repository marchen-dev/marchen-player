import type { JSX } from 'react'
import { sampleHost } from '@renderer/services/sample/embed'
import { AppHeader } from './components/layout/app-header/AppHeader'

import { RootLayout } from './components/layout/root/RootLayout'
import { Sidebar } from './components/layout/sidebar'
import { AnnouncementRoot } from './components/modules/app/Announcement'
import { DesktopPromo } from './components/modules/app/DesktopPromo'
import { MobileNotice } from './components/modules/app/MobileNotice'
import { Prepare } from './components/modules/app/Prepare'
import { PlaybackHistoryDialog } from './components/modules/history/PlaybackHistoryDialog'
import { EmbeddedSample } from './components/modules/player/sample/EmbeddedSample'
import { FeedbackDialog } from './components/modules/shared/FeedbackDialog'
import AnimatedOutlet from './components/ui/animate/AnimatedOutlet'
import { useNetworkToast } from './hooks/use-network-toast'
import { useUpdateToast } from './hooks/use-update-toast'
import { isPhone, isWeb } from './lib/utils'
import { RootProviders } from './providers'
import { IpcListener } from './providers/IpcListener'

function App(): JSX.Element {
  if (sampleHost)
    return (
      <RootProviders>
        <EmbeddedSample host={sampleHost} />
      </RootProviders>
    )
  return (
    <RootProviders>
      <Prepare />

      <RootLayout>
        <AppHeader />
        <Sidebar />
        <Content />
        <FeedbackDialog />
        {/* 手机提示改用电脑打开，不再推荐手机装不了的桌面客户端；
            其余网页端首次访问推荐桌面客户端，只出现一次 */}
        {isPhone ? <MobileNotice /> : isWeb && <DesktopPromo />}
        {/* 远程通知（PostHog flag 下发），右下角与其他提示共用位置 */}
        {!isPhone && <AnnouncementRoot />}
        {!isWeb && (
          <>
            <IpcListener />
            {/* 把"网络状态"与"更新进度"的副作用从 sidebar 抽到根级，
                统一通过 toast 反馈，让 sidebar 内不再保留状态组件 */}
            <GlobalDesktopToasts />
            {/* 播放记录弹窗独立于路由，在根部只挂载一次 */}
            <PlaybackHistoryDialog />
          </>
        )}
      </RootLayout>
    </RootProviders>
  )
}

/**
 * 仅 Electron 桌面端挂载的全局 toast 适配器组件。
 * 不渲染任何 DOM，只跑两个订阅 hook：
 *  - useNetworkToast：网络异常 → destructive toast，恢复 → 自动 dismiss
 *  - useUpdateToast：下载进度 / 安装就绪 → 持续 toast
 * Web 端两个 hook 内部都自带 isWeb 兜底；这里再用 !isWeb 包一层避免重复订阅。
 */
const GlobalDesktopToasts = () => {
  useNetworkToast()
  useUpdateToast()
  return null
}

const Content = () => (
  <main>
    <AnimatedOutlet />
  </main>
)
export default App
