import type { FC, PropsWithChildren } from 'react'
/**
 * VideoProvider：根据 service state 决定渲染加载 UI / 对话框 / 播放器
 *
 * 零 useEffect 业务逻辑——只订阅 state$ 做纯渲染。
 * 所有操作通过 service 方法触发。
 */

import { MatchAnimeDialog } from '@renderer/components/modules/player/loading/dialog/MatchAnimeDialog'
import { LoadingProgress } from '@renderer/components/modules/player/loading/LoadingProgress'
import { Button } from '@renderer/components/ui/button'
import {
  usePlayerLoadingSelector,
  usePlayerLoadingService,
} from '@renderer/services/player-loading/hooks'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'

import { useTranslation } from 'react-i18next'
import { PlaybackError } from '../status/PlaybackError'
import { useLoadingHistoricalAnime } from './hooks'

interface VideoProviderProps extends PropsWithChildren {
  /** 本地文件加载失败时重新选择视频（Electron 打开文件对话框，Web 触发 input） */
  onReselect?: () => void
}

export const VideoProvider: FC<VideoProviderProps> = ({ children, onReselect }) => {
  // 处理从历史记录页面导航过来的情况
  const { restoring, failure, dismiss } = useLoadingHistoricalAnime()
  const { t } = useTranslation('player')

  const step = usePlayerLoadingSelector((s) => s.step)
  const service = usePlayerLoadingService()

  // 异步查找历史记录时仍是 idle，不显示首页，也允许用户退出等待。
  if (step === 'idle' && restoring)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4">
        <span role="status">{t('shell.preparing')}</span>
        <Button variant="ghost" onClick={dismiss}>
          {t('loadFailure.back')}
        </Button>
      </div>
    )

  if (step === 'idle' && failure)
    return (
      <div className="flex h-full items-center">
        <PlaybackError
          title={failure.title}
          description={failure.description}
          actions={[{ label: t('loadFailure.back'), run: dismiss }]}
        />
      </div>
    )

  // 远程优先播放的连接、历史校验和初始化都在播放器内完成。失败和选集仍走原界面。
  if (service.remotePlayFirstSession !== null && (step === 'importing' || step === 'matching')) {
    return children
  }

  // 加载中：显示进度条
  // waiting_user：显示进度条 + 对话框
  // ready/idle：显示 children；reloading 时保持当前播放器可见
  // error：加载阶段失败，同一位置原地切换为失败界面
  if (step === 'idle' || step === 'ready' || step === 'reloading') {
    return children
  }

  return (
    <>
      {/* 每次新加载按会话重新挂载：进度从 0 开始，延迟显示与按钮计时重新计算 */}
      <LoadingProgress key={service.sessionId} onReselect={onReselect} />
      {step === 'waiting_user' && <WaitingUserDialog key={`match-${service.sessionId}`} />}
    </>
  )
}

/**
 * 等待用户选择的对话框
 * 独立组件避免不必要的重渲染
 */
const WaitingUserDialog: FC = () => {
  const service = usePlayerLoadingService()
  const state = usePlayerLoadingSelector((s) => (s.step === 'waiting_user' ? s : null))

  if (!state || state.step !== 'waiting_user') return null

  return (
    <MatchAnimeDialog
      allowImport
      matchData={state.matchData}
      onSelected={(params, action) => {
        if (!params) {
          captureFeatureUsed('danmaku_match', 'play_now')
          service.playNow({ remember: action === 'playDirectly' })
          return
        }
        captureFeatureUsed('danmaku_match', 'select')
        service.selectMatch(params)
      }}
      waitingForMatch
    />
  )
}
