import type { ErrorState } from '@marchen-dev/player-loading'
import type {
  LoadFailureAction,
  LoadFailureView,
} from '@renderer/services/player-loading/load-failure'
import type { FC } from 'react'
import { useClosePlayer } from '@renderer/features/player/navigation/playback'
import { errorDetail } from '@renderer/lib/errors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { RouteName } from '@renderer/router/name'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { PlaybackError } from '../status/PlaybackError'
import { openRemoteVideoDialog } from './RemoteVideoDialog'

interface LoadFailureProps {
  state: ErrorState
  failure: LoadFailureView
  /** 本地文件重新选择；由播放页提供，未提供时不显示该操作 */
  onReselect?: () => void
}

export const LoadFailure: FC<LoadFailureProps> = ({ state, failure, onReselect }) => {
  const service = usePlayerLoadingService()
  const navigate = useNavigate()
  const closePlayer = useClosePlayer()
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
        navigate(`${RouteName.MEDIA_SOURCES}?source=${encodeURIComponent(provider.sourceId)}`, {
          replace: true,
        })
    }
  }

  return (
    <PlaybackError
      title={failure.title}
      description={failure.description}
      detail={failure.reportable ? (errorDetail(state.error) ?? undefined) : undefined}
      reportable={failure.reportable}
      actions={[
        ...available.map((action) => ({
          label: t(`loadFailure.actions.${action}`),
          run: () => run(action),
        })),
        { label: t('loadFailure.back'), run: closePlayer },
      ]}
    >
      {file && (
        <p
          lang={CONTENT_LANG}
          title={state.localRequest?.path ?? file.name}
          className="mt-1 truncate text-sm opacity-70"
        >
          {file.name}
        </p>
      )}
    </PlaybackError>
  )
}
