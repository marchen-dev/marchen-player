import type { PromoOutcome, PromoTrigger } from '@renderer/services/sample/promo-policy'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { promoBlockedAtom, samplePromoOpenAtom } from '@renderer/atoms/player-toast'
import { jotaiStore } from '@renderer/atoms/store'
import {
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from '@renderer/components/ui/toast/toast'
import { DESKTOP_DOWNLOAD_URL } from '@renderer/constants'
import { usePlaybackViewModel, usePlayerRuntime } from '@renderer/services/player-runtime'
import { sampleHost } from '@renderer/services/sample/embed'
import {
  applyPromoOutcome,
  markPromoShown,
  promoDueByPause,
  promoDueByWatch,
  SAMPLE_PROMO,
} from '@renderer/services/sample/promo-policy'
import {
  addSampleWatchedMs,
  getPromoState,
  getSampleWatchedMs,
  setPromoState,
} from '@renderer/services/sample/session'
import { telemetry } from '@renderer/services/telemetry'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { getPlayerOperationId } from '@renderer/services/telemetry/player-loading-observer'
import { useAtomValue } from 'jotai'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { noticeAction, playerNoticeSurface } from '../../shared/NoticeCard'
import { cornerMotion, useNoticePlacement } from '../toast/use-notice-placement'

/** 每秒检查一次播放状态，累计实际观看时长并判断里程碑与提示时机 */
const TICK_MS = 1_000
const MILESTONES = [
  { id: '1m', ms: 60_000 },
  { id: '5m', ms: 5 * 60_000 },
  { id: '10m', ms: 10 * 60_000 },
] as const

interface SampleSessionProps {
  sampleId: string
  hash: string
  url: string
}

/**
 * 示例视频的播放会话：只在播放示例时挂载（Web 端、来源为 sample），其他视频不会渲染。
 *
 * - 累计实际观看时长（只计 playing 状态），上报 1 / 5 / 10 分钟与播完的里程碑
 * - 播放失败时上报一次，并补发 HEAD 取得 HTTP 状态码，区分 CDN 回源失败与解码问题
 * - 按 promo-policy 的规则在右下角提示下载桌面客户端；全屏或操作提示还在时先等着
 */
export const SampleSession = ({ sampleId, hash, url }: SampleSessionProps) => {
  const runtime = usePlayerRuntime()
  const view = usePlaybackViewModel()
  const engine = useAtomValue(playerEngineStateAtom)
  const promoBlocked = useAtomValue(promoBlockedAtom)
  const promoBlockedRef = useRef(promoBlocked)
  promoBlockedRef.current = promoBlocked
  const [promo, setPromo] = useState<number | null>(null)
  const promoOpenRef = useRef(false)
  promoOpenRef.current = Boolean(promo)
  // 对外公布下载提示是否在显示：远程通知与它共用位置，先让位
  useEffect(() => {
    jotaiStore.set(samplePromoOpenAtom, promo !== null)
  }, [promo])
  useEffect(() => () => jotaiStore.set(samplePromoOpenAtom, false), [])
  const [startedAt] = useState(() => performance.now())
  const failedRef = useRef(false)

  // 观看时长、里程碑与提示时机
  useEffect(() => {
    const reported = new Set<string>()
    let pausedSince: number | undefined
    let last = performance.now()
    let endedReported = false
    const operationId = () => getPlayerOperationId(hash)

    const show = (trigger: PromoTrigger, now: number) => {
      const state = getPromoState()
      setPromoState(markPromoShown(state, getSampleWatchedMs(), now))
      setPromo(state.shown + 1)
      // value 为「触发方式:第几次」，用来看哪种时机、第几次出现后基本没人点
      captureFeatureUsed('sample_promo', 'shown', `${trigger}:${state.shown + 1}`)
    }

    const timer = window.setInterval(() => {
      const now = performance.now()
      const status = runtime.state.status
      if (status === 'playing') addSampleWatchedMs(now - last)
      last = now
      const watched = getSampleWatchedMs()

      for (const milestone of MILESTONES) {
        if (watched < milestone.ms || reported.has(milestone.id)) continue
        reported.add(milestone.id)
        telemetry.capture('sample_progress', {
          sample_id: sampleId,
          operation_id: operationId(),
          milestone: milestone.id,
          watched_ms: Math.round(watched),
        })
      }
      if (status === 'ended' && !endedReported) {
        endedReported = true
        telemetry.capture('sample_progress', {
          sample_id: sampleId,
          operation_id: operationId(),
          milestone: 'end',
          watched_ms: Math.round(watched),
        })
      }

      pausedSince = status === 'paused' ? (pausedSince ?? now) : undefined
      // 提示已在显示、操作提示还在、或处于全屏时先不出现，条件满足后下一次检查再补出
      if (
        sampleHost ||
        promoOpenRef.current ||
        promoBlockedRef.current ||
        document.fullscreenElement
      )
        return
      const state = getPromoState()
      const due = promoDueByWatch(state, watched)
      if (due) return show(due, now)
      if (pausedSince !== undefined && promoDueByPause(state, watched, now - pausedSince, now))
        show('pause', now)
    }, TICK_MS)
    return () => window.clearInterval(timer)
  }, [runtime, sampleId, hash])

  // 播放失败：资源核对失败表现为内核错误，播放中出错表现为播放状态 error；同一次会话只上报一次
  const playbackError = view.status === 'error' ? view.error : undefined
  const engineError = engine?.error
  useEffect(() => {
    if (failedRef.current || (!playbackError && !engineError)) return
    failedRef.current = true
    const elapsed = Math.round(performance.now() - startedAt)
    void probeStatus(url).then((status) =>
      telemetry.capture('sample_load_failed', {
        sample_id: sampleId,
        operation_id: getPlayerOperationId(hash),
        stage: playbackError ? 'playback' : 'resource',
        error_code: playbackError?.code ?? 'resource',
        http_status: status,
        elapsed_ms: elapsed,
      }),
    )
  }, [playbackError, engineError, url, sampleId, hash, startedAt])

  const close = (outcome: PromoOutcome) => {
    setPromoState(applyPromoOutcome(getPromoState(), outcome))
    captureFeatureUsed('sample_promo', outcome, promo ?? undefined)
    setPromo(null)
  }

  if (promoBlocked) return null
  return <SamplePromoToast promo={promo} onClose={close} />
}

/** 下载提示里的亮点；文字在渲染时按 id 取 `samplePromo.highlights.<id>` */
const PROMO_HIGHLIGHTS = ['library', 'mediaSources', 'remote'] as const

/** 失败后补发 HEAD 取 HTTP 状态码；请求本身失败（断网、跨域被拦）时为 0 */
const probeStatus = async (url: string): Promise<number> => {
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' })
    return response.status
  } catch {
    return 0
  }
}

const SamplePromoToast = ({
  promo,
  onClose,
}: {
  /** 本次打开页面第几次出现；null 为未显示 */
  promo: number | null
  onClose: (outcome: PromoOutcome) => void
}) => {
  const { t } = useTranslation('player')
  // Radix 的 onOpenChange 不区分自动收起与关闭按钮，用户操作先记下来
  const viewport = useNoticePlacement<HTMLOListElement>(Boolean(promo))
  const outcomeRef = useRef<PromoOutcome>('auto_hide')

  return (
    // 每条提示独立计时；鼠标悬停时 Radix 自动暂停计时
    <ToastProvider key={promo ?? undefined} duration={SAMPLE_PROMO.visibleMs}>
      {promo && (
        <Toast
          key={promo}
          data-sample-promo
          open
          onOpenChange={(open) => {
            if (open) return
            onClose(outcomeRef.current)
            outcomeRef.current = 'auto_hide'
          }}
          className={`${playerNoticeSurface} flex-col items-stretch gap-3 space-x-0`}
        >
          <div className="min-w-0 flex-1 space-y-1">
            <ToastTitle className="text-[15px] font-medium">{t('samplePromo.title')}</ToastTitle>
            {/* 固定一条，列出网页版没有的亮点 */}
            <ToastDescription asChild>
              <ul className="space-y-0.5 text-white/70">
                {PROMO_HIGHLIGHTS.map((id) => (
                  <li key={id} className="flex gap-1.5">
                    <span aria-hidden>·</span>
                    {t(`samplePromo.highlights.${id}`)}
                  </li>
                ))}
              </ul>
            </ToastDescription>
          </div>
          <ToastAction
            altText={t('samplePromo.downloadAlt')}
            className={`${noticeAction} self-end`}
            onClick={() => {
              outcomeRef.current = 'download'
              window.open(DESKTOP_DOWNLOAD_URL, '_blank', 'noopener,noreferrer')
            }}
          >
            {t('samplePromo.download')}
          </ToastAction>
          <ToastClose
            aria-label={t('samplePromo.close')}
            className="top-3 right-3 text-white/70 opacity-100 hover:text-white"
            onClick={() => {
              outcomeRef.current = 'dismiss'
            }}
          />
        </Toast>
      )}
      <ToastViewport
        aria-label={t('samplePromo.viewportLabel')}
        ref={viewport}
        className={`${cornerMotion} absolute top-auto right-4 bottom-4 w-[min(360px,calc(100%-2rem))] p-0 sm:right-4 sm:bottom-4`}
      />
    </ToastProvider>
  )
}
