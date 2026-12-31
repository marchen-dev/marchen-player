import type { ReactNode } from 'react'
import { openFeedbackDialog } from '@renderer/atoms/feedback'
import { Button } from '@renderer/components/ui/button'
import { cn } from '@renderer/lib/utils'
import { getLastImportOperationId } from '@renderer/services/telemetry/local-log'
import { useTranslation } from 'react-i18next'

interface Props {
  title?: string
  description?: string
  detail?: string
  overlay?: boolean
  children?: ReactNode
  reportable?: boolean
  actions: { label: string; run: () => void }[]
}

export function PlaybackError({
  title,
  description,
  detail,
  actions,
  children,
  overlay,
  reportable = true,
}: Props) {
  const { t } = useTranslation('player')
  const heading = title ?? t('failure.title')
  const feedback = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    openFeedbackDialog({
      source: 'playback_error',
      prefill: detail
        ? t('failure.feedbackPrefillWithDetail', { description: description ?? heading, detail })
        : t('failure.feedbackPrefill', { description: description ?? heading }),
      operationId: getLastImportOperationId(),
    })
  }
  return (
    <div
      data-player-compatibility-error={overlay || undefined}
      className={cn(
        'flex h-full w-full [scrollbar-gutter:stable_both-edges] items-center justify-center overflow-auto px-5',
        overlay ? 'absolute inset-0 z-30 bg-black/80 text-white' : 'text-foreground',
      )}
    >
      <div className="no-drag-region my-auto w-full max-w-sm py-6 text-center">
        <div role="alert">
          <h2 className="text-base font-semibold">{heading}</h2>
          {children}
          {description && (
            <p className="mt-2 text-sm leading-6 break-words opacity-70">{description}</p>
          )}
        </div>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {actions.map(({ label, run }, i) => (
            <Button
              key={label}
              onClick={run}
              variant={i ? 'secondary' : 'default'}
              className={cn(
                'min-w-20',
                overlay &&
                  (i
                    ? 'bg-white/10 text-white hover:bg-white/20'
                    : 'bg-white text-black hover:bg-white/90'),
              )}
            >
              {label}
            </Button>
          ))}
        </div>
        {(detail || reportable) && (
          <details className="relative mt-4 text-xs">
            <summary className="cursor-pointer py-1 opacity-60 hover:opacity-90">
              {t('failure.details')}
            </summary>
            {/* 详情向下展开，不参与上方错误信息的垂直居中。 */}
            <div className="absolute inset-x-0 top-full pb-6">
              {detail && (
                <p className="mt-2 max-h-32 overflow-auto text-left leading-5 break-words whitespace-pre-wrap opacity-70 select-text">
                  {detail}
                </p>
              )}
              {reportable && (
                <button
                  type="button"
                  className="mt-2 underline-offset-4 opacity-70 hover:underline"
                  onClick={feedback}
                >
                  {t('failure.feedback')}
                </button>
              )}
            </div>
          </details>
        )}
      </div>
    </div>
  )
}
