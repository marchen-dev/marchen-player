import type { Ref } from 'react'
import type { PlayerDropHandler } from './PlayerFileDrop'
import type { PlayerRotation } from './setting/PlayerSettingsPanel'
import { PlayerProvider, PlayerSurface, usePlayer, usePlayerState } from '@marchen-dev/player-react'
import { isSampleKind, isStreamedKind } from '@marchen-dev/shared/media'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { usePlayerSettingsValue } from '@renderer/atoms/settings/player'
import { PlayerAnnouncementHost } from '@renderer/components/modules/app/Announcement'
import { PreviewSession } from '@renderer/features/player/media/preview-session'
import { assetsBaseURL } from '@renderer/features/player/platform/sdk-source'
import { usePlayerSession } from '@renderer/features/player/session/use-player-session'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { getPlayerLoadingService } from '@renderer/services/player-loading/index'
import {
  createPlayerPorts,
  isPlayerSessionReady,
  NativeDanmakuProvider,
  NativeDanmakuSurface,
  NativeSubtitleProvider,
  PlayerPortalRoot,
  PlayerRuntimeProvider,
  usePlaybackSessionObservers,
} from '@renderer/services/player-runtime'
import { sampleHost } from '@renderer/services/sample/embed'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useAtomValue } from 'jotai'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlayerControls } from './controls'
import { PlayerFileDrop } from './PlayerFileDrop'
import { SampleSession } from './sample/SampleSession'
import {
  DanmakuSurface,
  InteractionSurface,
  PlayerShell,
  PlayerWindowChrome,
  SubtitleSurface,
} from './shell'
import { usePlaybackWindowRatio } from './shell/usePlaybackWindowRatio'
import { useSurfaceClickGestures } from './shell/useSurfaceClickGestures'
import { PlaybackFailureState } from './status/PlaybackFailureState'
import { PlaybackStatusOverlay } from './status/PlaybackStatusOverlay'
import { PlayerToastHost } from './toast/PlayerToastHost'
import { usePictureInPicture } from './usePictureInPicture'

/** 双内核共用宿主，控制器、字幕与弹幕跨内核切换保持挂载。 */
interface PlayerProps {
  dropRef?: Ref<PlayerDropHandler>
  remoteStart?: boolean
}
export const NativePlayer = (props: PlayerProps) => (
  <PlayerProvider options={{ assetsBaseURL: assetsBaseURL() }}>
    <PlayerContent {...props} />
  </PlayerProvider>
)
function PlayerContent({ dropRef, remoteStart = false }: PlayerProps) {
  const player = usePlayer()
  const [dragging, setDragging] = useState(false)
  const playable = usePlayerState((s) => s.canPlay)
  const { runtime, video } = usePlayerSession()
  const { t } = useTranslation('player')
  const rootRef = useRef<HTMLElement | null>(null)
  const ports = useMemo(() => createPlayerPorts(), [])
  const [rotation, setRotation] = useState<PlayerRotation>(0)
  const [fullscreen, setFullscreen] = useState(ports.fullscreen.getSnapshot().active)
  const engine = useAtomValue(playerEngineStateAtom)
  useEffect(() => {
    if (!video) return
    video.dataset.playerVideo = ''
    video.toggleAttribute('data-player-compat-video', engine?.actual === 'compat')
    video.dataset.rotation = String(rotation)
    video.setAttribute('aria-label', t('shell.video'))
    if (playable && player?.getSnapshot().canPlay) player.setRotation(rotation)
  }, [video, engine?.actual, player, playable, rotation, t])
  const preparedVideo = usePlayerLoadingSelector((state) =>
    state.step === 'ready' || state.step === 'reloading' ? state.video : null,
  )
  const title = preparedVideo?.name ?? ''
  const sampleSource = isSampleKind(preparedVideo?.source) ? preparedVideo.source : undefined
  const playlistActions = usePlaybackSessionObservers({
    runtime,
    video,
    ports,
    hash: preparedVideo?.hash,
    source: preparedVideo?.source,
  })
  const sessionReady = isPlayerSessionReady(runtime, preparedVideo, ports.subtitles)
  // 画中画只绑定原生 video；兼容内核的静音呈现元素不参与
  const pictureInPicture = usePictureInPicture(video, engine, sessionReady)

  useEffect(() => () => ports.sourceLifecycle.dispose(), [ports])
  useEffect(() => ports.fullscreen.subscribe((snapshot) => setFullscreen(snapshot.active)), [ports])

  // URL 弹窗已收起，远程准备期间仍允许 Esc 取消。全屏和弹窗保留自己的按键行为。
  const preparingRemote =
    remoteStart && !playable && !fullscreen && !engine?.error && !engine?.reconnecting
  useEffect(() => {
    if (!preparingRemote) return
    const cancel = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat)
        return
      if (document.querySelector('[role="dialog"][data-state="open"], [aria-modal="true"]')) return
      event.preventDefault()
      getPlayerLoadingService().cancel()
    }
    window.addEventListener('keydown', cancel)
    return () => window.removeEventListener('keydown', cancel)
  }, [preparingRemote])

  const previewSource = engine?.formatUnsupported ? undefined : preparedVideo?.source
  const preview = useMemo(
    () =>
      previewSource
        ? new PreviewSession(previewSource, rotation, () => player?.media ?? null)
        : undefined,
    [previewSource, rotation, player],
  )
  useEffect(() => preview?.close, [preview])
  const toggleFullscreen = () => {
    if (rootRef.current) {
      captureFeatureUsed('fullscreen', fullscreen ? 'exit' : 'enter')
      void ports.fullscreen.toggle(rootRef.current)
    }
  }

  const { enableClickToTogglePlay, autoResizeWindow } = usePlayerSettingsValue()
  usePlaybackWindowRatio(video, rotation, autoResizeWindow)
  const surfaceGestures = useSurfaceClickGestures({
    // 加载和重连时也能拖动窗口，单击播放仍需等媒体就绪。
    dragEnabled: !fullscreen && !engine?.error,
    clickEnabled: enableClickToTogglePlay && sessionReady && playable,
    onClick: () => void runtime?.commands.togglePlayback(),
    onDoubleClick: toggleFullscreen,
  })

  const exitFullscreen = () => {
    captureFeatureUsed('fullscreen', 'exit')
    void ports.fullscreen.exit()
  }

  return (
    <PlayerShell rootRef={rootRef} title={title}>
      <PlayerPortalRoot>
        {preparedVideo && !engine?.error && (
          <PlayerRuntimeProvider runtime={runtime}>
            <PlayerToastHost key={preparedVideo.hash} />
          </PlayerRuntimeProvider>
        )}
        {!sampleHost && <PlayerAnnouncementHost />}
        {!sessionReady && <PlayerWindowChrome onClose={() => getPlayerLoadingService().cancel()} />}
        <PlayerSurface className="absolute inset-0 z-0" />
        {(remoteStart || preparedVideo) && (
          <PlaybackStatusOverlay dragging={dragging && playable} remoteStart={remoteStart} />
        )}
        <SubtitleSurface />
        <InteractionSurface {...surfaceGestures} />
        {sessionReady && runtime && preparedVideo && ports.subtitles ? (
          <PlayerRuntimeProvider runtime={runtime}>
            <NativeDanmakuProvider>
              <NativeSubtitleProvider
                video={video}
                rotation={rotation}
                runtime={runtime}
                catalog={ports.subtitles}
                source={preparedVideo.source}
                hash={preparedVideo.hash}
              >
                <NativeDanmakuSurface />
                <PlayerFileDrop ref={dropRef} />
                <PlayerControls
                  automaticStart={playlistActions.automaticStart}
                  waitingForNext={playlistActions.waitingForNext}
                  onScrubbing={setDragging}
                  showControls={playable && !engine?.error && !engine?.reconnecting}
                  onClose={() => getPlayerLoadingService().cancel()}
                  capabilities={ports.capabilities}
                  onPreview={preview?.request}
                  remotePreview={isStreamedKind(previewSource)}
                  playlist={playlistActions.playlist}
                  onSelectPlaylist={playlistActions.onSelectPlaylist}
                  onRefreshPlaylist={playlistActions.refreshPlaylist}
                  onPrevious={playlistActions.onPrevious}
                  onNext={playlistActions.onNext}
                  rotation={rotation}
                  fullscreen={fullscreen}
                  onRotationChange={setRotation}
                  pictureInPicture={pictureInPicture}
                  onFullscreen={
                    sampleHost && !document.fullscreenEnabled ? undefined : toggleFullscreen
                  }
                  onExitFullscreen={fullscreen ? exitFullscreen : undefined}
                  video={video}
                />
                <PlaybackFailureState />
                {/* 示例视频的观看统计与下载提示：只有来源是示例时才挂载，其他视频不受影响 */}
                {sampleSource && (
                  <SampleSession
                    key={preparedVideo?.hash}
                    sampleId={sampleSource.sampleId}
                    hash={sampleSource.hash}
                    url={sampleSource.url}
                  />
                )}
              </NativeSubtitleProvider>
            </NativeDanmakuProvider>
          </PlayerRuntimeProvider>
        ) : (
          <DanmakuSurface />
        )}
      </PlayerPortalRoot>
    </PlayerShell>
  )
}
