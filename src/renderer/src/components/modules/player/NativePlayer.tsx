import type { Ref } from 'react'
import type { PlayerDropHandler } from './PlayerFileDrop'
import type { PlayerRotation } from './setting/PlayerSettingsPanel'
import { isSampleKind } from '@marchen/shared/media'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { usePlayerSettingsValue } from '@renderer/atoms/settings/player'
import { PlayerAnnouncementHost } from '@renderer/components/modules/app/Announcement'
import { PreviewSession } from '@renderer/services/media/preview/session'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { getPlayerLoadingService } from '@renderer/services/player-loading/index'
import {
  createPlayerPorts,
  isPlayerSessionReady,
  NativeDanmakuProvider,
  NativeDanmakuSurface,
  NativeSubtitleProvider,
  PlaybackVisualStateBridge,
  PlayerPortalRoot,
  PlayerRuntimeProvider,
  useNativePlayerRuntime,
  usePlaybackSessionObservers,
} from '@renderer/services/player-runtime'
import { sampleHost } from '@renderer/services/sample/embed'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useAtomValue } from 'jotai'
import { useEffect, useMemo, useRef, useState } from 'react'
import { PlayerControls } from './controls'
import { PlayerFileDrop } from './PlayerFileDrop'
import { SampleSession } from './sample/SampleSession'
import {
  DanmakuSurface,
  InteractionSurface,
  PlayerCompatibilityNotice,
  PlayerShell,
  PlayerWindowChrome,
  SubtitleSurface,
  VideoSurface,
} from './shell'
import { usePlaybackWindowRatio } from './shell/usePlaybackWindowRatio'
import { useSurfaceClickGestures } from './shell/useSurfaceClickGestures'
import { PlayerToastHost } from './toast/PlayerToastHost'
import { usePictureInPicture } from './usePictureInPicture'

/** 双内核共用宿主，控制器、字幕与弹幕跨内核切换保持挂载。 */
export const NativePlayer = ({ dropRef }: { dropRef?: Ref<PlayerDropHandler> }) => {
  const rootRef = useRef<HTMLElement | null>(null)
  const ports = useMemo(() => createPlayerPorts(), [])
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  const [compatVideo, setCompatVideo] = useState<HTMLVideoElement | null>(null)
  const [rotation, setRotation] = useState<PlayerRotation>(0)
  const [fullscreen, setFullscreen] = useState(ports.fullscreen.getSnapshot().active)
  const fallbackState = useMemo(() => new PlaybackVisualStateBridge(), [])
  fallbackState.bindRotation(rotation, setRotation)
  const runtime = useNativePlayerRuntime(video, compatVideo)
  const engine = useAtomValue(playerEngineStateAtom)
  const activeVideo = engine?.actual === 'compat' ? compatVideo : video
  const preparedVideo = usePlayerLoadingSelector((state) =>
    state.step === 'ready' || state.step === 'reloading' ? state.video : null,
  )
  const title = preparedVideo?.name ?? ''
  const sampleSource = isSampleKind(preparedVideo?.source) ? preparedVideo.source : undefined
  const playlistActions = usePlaybackSessionObservers({
    runtime,
    video,
    compatVideo,
    ports,
    hash: preparedVideo?.hash,
    source: preparedVideo?.source,
  })
  const sessionReady = isPlayerSessionReady(runtime, video, preparedVideo, ports.subtitles)
  // 画中画只绑定原生 video；兼容内核的静音呈现元素不参与
  const pictureInPicture = usePictureInPicture(video, engine, sessionReady)

  useEffect(() => () => ports.sourceLifecycle.dispose(), [ports])
  useEffect(() => ports.fullscreen.subscribe((snapshot) => setFullscreen(snapshot.active)), [ports])

  const previewSource = engine?.formatUnsupported ? undefined : preparedVideo?.source
  const preview = useMemo(
    () => (previewSource ? new PreviewSession(previewSource, rotation) : undefined),
    [previewSource, rotation],
  )
  useEffect(() => preview?.close, [preview])
  const toggleFullscreen = () => {
    if (rootRef.current) {
      captureFeatureUsed('fullscreen', fullscreen ? 'exit' : 'enter')
      void ports.fullscreen.toggle(rootRef.current)
    }
  }

  const { enableClickToTogglePlay, autoResizeWindow } = usePlayerSettingsValue()
  usePlaybackWindowRatio(activeVideo, rotation, autoResizeWindow)
  const togglePlayback = () => {
    if (!runtime) return
    if (runtime.state.status === 'playing') runtime.commands.pause()
    else void runtime.commands.play()
  }
  const surfaceGestures = useSurfaceClickGestures({
    // 会话未就绪时画面上是加载 / 匹配界面，单击不应触发播放
    clickEnabled: enableClickToTogglePlay && sessionReady,
    onClick: togglePlayback,
    onDoubleClick: toggleFullscreen,
  })

  const exitFullscreen = () => {
    captureFeatureUsed('fullscreen', 'exit')
    void ports.fullscreen.exit()
  }

  const shell = (
    <PlayerShell rootRef={rootRef} title={title}>
      <PlayerPortalRoot>
        {preparedVideo && !engine?.error && <PlayerToastHost key={preparedVideo.hash} />}
        {!sampleHost && <PlayerAnnouncementHost />}
        {!sessionReady && <PlayerWindowChrome onClose={() => getPlayerLoadingService().cancel()} />}
        <VideoSurface videoRef={setVideo} rotation={rotation} />
        <VideoSurface
          videoRef={setCompatVideo}
          rotation={rotation}
          muted
          hidden
          data-player-compat-video
        />
        <SubtitleSurface />
        {sessionReady ? <NativeDanmakuSurface /> : <DanmakuSurface />}
        {/* 单击播放 / 双击全屏仅绑定画面层，避免设置菜单、弹窗等 Portal 事件冒泡后误触发。 */}
        <InteractionSurface {...surfaceGestures} />
        {sessionReady && (
          <>
            <PlayerFileDrop ref={dropRef} />
            <PlayerControls
              onClose={() => getPlayerLoadingService().cancel()}
              capabilities={ports.capabilities}
              onPreview={preview?.request}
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
              video={activeVideo}
            />
            <PlayerCompatibilityNotice
              capabilities={ports.capabilities}
              onExit={() => getPlayerLoadingService().cancel()}
            />
            {/* 示例视频的观看统计与下载提示：只有来源是示例时才挂载，其他视频不受影响 */}
            {sampleSource && (
              <SampleSession
                key={preparedVideo?.hash}
                sampleId={sampleSource.sampleId}
                hash={sampleSource.hash}
                url={sampleSource.url}
              />
            )}
          </>
        )}
      </PlayerPortalRoot>
    </PlayerShell>
  )

  if (!runtime || !video || !preparedVideo || !ports.subtitles) return shell

  return (
    <PlayerRuntimeProvider runtime={runtime}>
      <NativeDanmakuProvider fallbackState={fallbackState}>
        <NativeSubtitleProvider
          video={activeVideo ?? video}
          runtime={runtime}
          catalog={ports.subtitles}
          source={preparedVideo.source}
          hash={preparedVideo.hash}
          fallbackState={fallbackState}
        >
          {shell}
        </NativeSubtitleProvider>
      </NativeDanmakuProvider>
    </PlayerRuntimeProvider>
  )
}
