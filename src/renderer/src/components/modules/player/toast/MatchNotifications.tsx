import type { LoadingState } from '@marchen-dev/player-loading'
import type { TranslationTarget } from '@renderer/services/translation/assets/manifest'
import { LANGUAGE_NATIVE_NAMES } from '@marchen-dev/i18n'
import { showPlayerSettingsPanel } from '@renderer/atoms/player'
import { playerToast } from '@renderer/atoms/player-toast'
import {
  appSettingAtom,
  markTranslationPromptAnswered,
  setTranslationPreloadOptOut,
} from '@renderer/atoms/settings/app'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { jotaiStore } from '@renderer/atoms/store'
import { useTranslationDownloadConfirm } from '@renderer/components/modules/shared/TranslationDownloadConfirm'
import { db } from '@renderer/database/db'
import { TRANSLATION_ASSETS_BASE } from '@renderer/lib/env'
import { formatNumber, getLanguage, t } from '@renderer/lib/i18n'
import {
  usePlayerLoadingSelector,
  usePlayerLoadingService,
} from '@renderer/services/player-loading/hooks'
import {
  getBackgroundMatchSummary,
  getMatchInfo,
  unmatchedNoticeHash,
} from '@renderer/services/player-loading/match-info'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime'
import { sampleHost } from '@renderer/services/sample/embed'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import {
  shouldAskDanmakuTranslation,
  translationTargetForLanguage,
} from '@renderer/services/translation/policy'
import {
  browserSupportEnvironment,
  detectUnsupportedReason,
} from '@renderer/services/translation/support'
import { useEffect } from 'react'
import { showMatchAnimeDialog } from '../loading/dialog/hooks'

let translationAskedThisRun = false
const resolveTranslationPrompt = (
  info: ReturnType<typeof getMatchInfo>,
): TranslationTarget | null => {
  const uiTarget = translationTargetForLanguage(getLanguage())
  // 简体中文界面在这里就结束，不做后面的环境检测
  if (!uiTarget) return null
  const ask = shouldAskDanmakuTranslation({
    uiTarget,
    supported: detectUnsupportedReason(browserSupportEnvironment(TRANSLATION_ASSETS_BASE)) === null,
    prompt: jotaiStore.get(appSettingAtom).danmakuTranslationPrompt,
    translationEnabled: jotaiStore.get(playerSettingAtom).danmakuTranslation.enabled,
    askedThisRun: translationAskedThisRun,
    loaded: info.matched && !info.failed && !info.unmatched && !info.matchFailed,
    count: info.count,
  })
  return ask ? uiTarget : null
}

function useUnmatchedNotice() {
  const hash = usePlayerLoadingSelector(unmatchedNoticeHash)
  useEffect(() => {
    if (!hash || !jotaiStore.get(playerSettingAtom).enableDanmaku) return
    let cancelled = false
    const remove = () => {
      cancelled = true
      playerToast.remove('unmatched')
    }
    const unsubscribe = jotaiStore.sub(playerSettingAtom, () => {
      if (!jotaiStore.get(playerSettingAtom).enableDanmaku) remove()
    })
    async function show(videoHash: string) {
      try {
        if ((await db.history.get(videoHash))?.unmatchedNoticeDismissed) return
      } catch (error) {
        reportOperationalError('player', 'history.read_unmatched_notice', error)
      }
      if (cancelled) return
      playerToast.push({
        key: 'unmatched',
        kind: 'guide',
        message: t('player:matchToast.title.unmatched'),
        actions: [
          {
            label: t('player:matchToast.action.unmatched'),
            run: () => showMatchAnimeDialog(true, videoHash),
          },
        ],
        onCloseClick: () => {
          void db.history
            .update(videoHash, { unmatchedNoticeDismissed: true })
            .catch((error) =>
              reportOperationalError('player', 'history.dismiss_unmatched_notice', error),
            )
        },
      })
    }
    void show(hash)
    return () => {
      unsubscribe()
      remove()
    }
  }, [hash])
}

export function MatchNotifications() {
  useUnmatchedNotice()
  const service = usePlayerLoadingService()
  const portal = usePlayerPortalContainer()
  const { select, dialog } = useTranslationDownloadConfirm(portal)
  useEffect(() => {
    let previous: LoadingState | undefined
    const subscription = service.state$.subscribe((state) => {
      const before = previous
      previous = state
      if (state.step !== 'ready' || state.background) {
        playerToast.remove('match')
        return
      }
      const settled = before?.step === 'ready' && Boolean(before.background)
      if (before?.step === 'ready' && before.match === state.match && !settled) return
      playerToast.remove('match')
      if (
        !settled &&
        (state.playNowFrom === 'waiting_user' || state.playNowFrom === 'match_failed')
      )
        return
      const info = getMatchInfo(state)
      const summary = getBackgroundMatchSummary(
        before,
        state,
        jotaiStore.get(playerSettingAtom).enableDanmaku,
      )
      if (summary) {
        playerToast.push({
          key: 'match',
          kind: summary.count ? 'success' : 'info',
          duration: 5000,
          title: summary.title,
          message: summary.count
            ? t('player:matchToast.loaded', { total: formatNumber(summary.count) })
            : t('player:matchToast.empty'),
        })
      }
      if (state.matchOrigin === 'history' && !info.failed && before?.step !== 'reloading') return
      if (info.matchFailed || info.failed) {
        const retry = info.matchFailed ? 'matchFailed' : info.canRetry ? 'failed' : 'view'
        const title = info.matchFailed
          ? 'matchFailed'
          : info.recoveryFailed || info.count > 0
            ? 'updateFailed'
            : 'loadFailed'
        playerToast.push({
          key: 'match',
          kind: 'action',
          message: t(`player:matchToast.title.${title}`),
          actions: [
            {
              label: t(`player:matchToast.action.${retry}`),
              run: () => {
                if (retry === 'matchFailed') service.retryMatch()
                else if (retry === 'failed') service.retryDanmaku()
                else showPlayerSettingsPanel('danmaku')
              },
            },
          ],
        })
        return
      }
      if (!info.matched || (sampleHost && state.matchOrigin === 'sample')) return
      const target = resolveTranslationPrompt(info)
      if (target) {
        playerToast.push({
          key: 'translate',
          kind: 'guide',
          message: t('player:matchToast.translate.question', {
            language: LANGUAGE_NATIVE_NAMES[target],
          }),
          onShown: () => {
            if (translationAskedThisRun) return
            translationAskedThisRun = true
            captureFeatureUsed('danmaku_translation', 'prompt_shown', target)
          },
          actions: [
            {
              label: t('player:matchToast.translate.accept'),
              run: () => {
                captureFeatureUsed('danmaku_translation', 'prompt_accept', target)
                select(target)
              },
            },
            {
              label: t('player:matchToast.translate.decline'),
              run: () => {
                captureFeatureUsed('danmaku_translation', 'prompt_decline', target)
                markTranslationPromptAnswered()
                setTranslationPreloadOptOut(true)
              },
            },
          ],
        })
      }
    })
    return () => subscription.unsubscribe()
  }, [service, select])
  return dialog
}
