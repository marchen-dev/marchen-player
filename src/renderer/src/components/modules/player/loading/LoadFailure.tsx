import type { ErrorState } from '@marchen/player-loading'
import type {
  LoadFailureAction,
  LoadFailureView,
  LocalFailureReason,
} from '@renderer/services/player-loading/load-failure'
import type { FC } from 'react'
import { openFeedbackDialog } from '@renderer/atoms/feedback'
import { Button } from '@renderer/components/ui/button'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { RouteName } from '@renderer/router/name'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { getLastImportOperationId } from '@renderer/services/telemetry/local-log'
import { m } from 'framer-motion'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { openRemoteVideoDialog } from './RemoteVideoDialog'

interface LoadFailureProps {
  state: ErrorState
  failure: LoadFailureView
  /** 本地文件重新选择；由播放页提供，未提供时不显示该操作 */
  onReselect?: () => void
  reducedMotion?: boolean
}

/** 本地文件的图标随失败原因变化，图标本身说明「这个文件怎么了」 */
const REASON_ICONS: Record<LocalFailureReason, string> = {
  not_found: 'icon-[mingcute--file-search-line]',
  permission: 'icon-[mingcute--file-locked-line]',
  downloading: 'icon-[mingcute--file-download-line]',
  unknown: 'icon-[mingcute--file-warning-line]',
}

function failureIcon(state: ErrorState, failure: LoadFailureView): string {
  if (failure.file) return REASON_ICONS[failure.file.reason]
  if (state.providerRequest) return 'icon-[mingcute--server-line]'
  if (state.remoteRequest) return 'icon-[mingcute--unlink-line]'
  return REASON_ICONS.unknown
}

/**
 * 加载失败界面：图标、标题、一行补充（本地文件是文件名）和一排操作，与空态同一结构。
 *
 * 与加载进度共用同一位置，失败时原地切换；不显示停住的进度条，颜色保持中性。
 * 只有原因不明的失败才在按钮下方给「反馈问题」。失败界面同样接受拖入新视频，只是不再提示。
 */
export const LoadFailure: FC<LoadFailureProps> = ({
  state,
  failure,
  onReselect,
  reducedMotion,
}) => {
  const service = usePlayerLoadingService()
  const navigate = useNavigate()
  const { t } = useTranslation('player')
  const available = failure.actions.filter((action) => action !== 'reselect' || onReselect)
  const file = failure.file

  const run = (action: LoadFailureAction) => {
    const remote = state.remoteRequest
    const provider = state.providerRequest
    switch (action) {
      case 'retry':
        if (provider)
          service.loadFromProvider(provider.sourceId, provider.itemRef, provider.startFromBeginning)
        else if (remote) service.loadFromUrl(remote.url, remote.recordId)
        return
      case 'change_link':
        if (remote) openRemoteVideoDialog(remote.url, remote.recordId)
        return
      case 'reselect':
        onReselect?.()
        return
      case 'open_source':
        if (!provider) return
        // 先结束这次失败的加载，回到播放页时是空态而不是停在失败界面
        service.cancel()
        navigate(`${RouteName.MEDIA_SOURCES}?source=${encodeURIComponent(provider.sourceId)}`)
    }
  }

  return (
    <m.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reducedMotion ? 0 : 0.22, ease: 'easeOut' }}
      className="flex w-[420px] max-w-[80vw] flex-col items-center text-center"
    >
      <i
        aria-hidden="true"
        // 48px：比空态的 Logo 弱一档，又足以成为视觉重心；放大后颜色调浅一档，避免显得沉
        className={cn(failureIcon(state, failure), 'text-muted-foreground/70 text-5xl')}
      />

      <p role="alert" className="text-foreground mt-5 text-base font-semibold">
        {failure.title}
      </p>
      {file && (
        // 文件名是外部内容，按中文标注字形；完整路径放在悬停提示里，不单占一行
        <p
          lang={CONTENT_LANG}
          title={state.localRequest?.path ?? file.name}
          className="text-muted-foreground mt-1 w-full truncate text-sm"
        >
          {file.name}
        </p>
      )}
      {failure.description && (
        <p className="text-muted-foreground mt-1 text-sm">{failure.description}</p>
      )}

      <div className="mt-6 flex items-center gap-2">
        {available.map((action, index) => (
          <Button
            key={action}
            // 与空态页的入口按钮同为默认高度；最小宽度让「重试」「返回」这类两字按钮不显得局促
            className="min-w-20"
            variant={index === 0 ? 'default' : 'secondary'}
            onClick={() => run(action)}
          >
            {t(`loadFailure.actions.${action}`)}
          </Button>
        ))}
        <Button className="min-w-20" variant="secondary" onClick={() => service.cancel()}>
          {t('loadFailure.back')}
        </Button>
      </div>

      {failure.reportable && <FeedbackLink state={state} title={failure.title} />}
    </m.div>
  )
}

/**
 * 原因不明的失败才出现的「反馈问题」：打开预填好的反馈弹窗。
 * 底层错误原文与最近一次导入的操作 ID 随反馈一起提交，原文只用于诊断，不翻译。
 */
const FeedbackLink: FC<{ state: ErrorState; title: string }> = ({ state, title }) => {
  const { t } = useTranslation('player')

  const feedback = () => {
    // Web 全屏作用于播放器元素，弹窗挂在 body 上会被遮挡，先退出全屏
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    openFeedbackDialog({
      source: 'playback_error',
      prefill: t('loadFailure.feedbackPrefill', { title, detail: state.error.message }),
      operationId: getLastImportOperationId(),
    })
  }

  return (
    <button
      type="button"
      className="text-muted-foreground hover:text-foreground mt-4 text-xs transition-colors"
      onClick={feedback}
    >
      {t('loadFailure.feedback')}
    </button>
  )
}
