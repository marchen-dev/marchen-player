import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { errorDetail } from '@renderer/lib/errors'
import {
  usePlayerLoadingService,
  usePlayerLoadingState,
} from '@renderer/services/player-loading/hooks'
import { usePlaybackViewModel } from '@renderer/services/player-runtime'
import { getCompatSupport } from '@renderer/services/player-runtime/compat-support'
import { playSample } from '@renderer/services/sample/play'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'
import { openRemoteVideoDialog } from '../loading/RemoteVideoDialog'
import { PlaybackError } from './PlaybackError'

export function PlaybackFailureState() {
  const loading = usePlayerLoadingState()
  const service = usePlayerLoadingService()
  const state = usePlaybackViewModel()
  const engine = useAtomValue(playerEngineStateAtom)
  const { t } = useTranslation('player')
  if (engine?.reconnecting || engine?.switching || (!engine?.error && state.status !== 'error'))
    return null
  const source = 'video' in loading ? loading.video.source : undefined
  const error = state.status === 'error' ? state.error : undefined
  const detail = errorDetail(error ?? engine?.error, { domain: 'playback' }) ?? undefined
  const actions: { label: string; run: () => void }[] = []
  const retry = t('failure.retry')
  const support = getCompatSupport()
  const compatibilityError = error?.code === 'decode' || error?.code === 'not-supported'
  let description: string = t('failure.description.openFailed')
  if (source?.kind === 'provider-item') {
    actions.push({
      label: retry,
      run: () => service.loadFromProvider(source.sourceId, source.itemRef),
    })
    description = t('failure.description.provider')
  } else if (source?.kind === 'remote-url') {
    actions.push(
      { label: retry, run: () => service.loadFromUrl(source.url, source.hash) },
      { label: t('failure.changeLink'), run: () => openRemoteVideoDialog(source.url, source.hash) },
    )
    description = t('failure.description.remote')
  } else if (source?.kind === 'sample') {
    actions.push({ label: retry, run: () => playSample() })
    description = t('failure.description.sample')
  } else if (compatibilityError && engine && support.supported && !engine.formatUnsupported) {
    actions.push({
      label: engine.actual === 'compat' ? t('failure.retryCompat') : t('failure.retryWithCompat'),
      run: () => void engine.retryCompat(),
    })
  }
  if (engine?.failureKind) description = t(`shell.${engine.failureKind}`)
  else if (compatibilityError)
    description = t(
      support.supported ? 'failure.description.decode' : 'failure.description.nativeUnsupported',
    )
  else if (error?.code === 'source-unavailable')
    description = t('failure.description.sourceUnavailable')
  else if (error?.code === 'network') description = t('failure.description.network')
  else if (!support.supported) description = t('failure.description.unsupportedBrowser')
  return <PlaybackError overlay description={description} detail={detail} actions={actions} />
}
