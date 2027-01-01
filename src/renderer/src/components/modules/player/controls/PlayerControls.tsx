import type { PlayerCapabilities, PlaylistEntry } from '@renderer/services/player-runtime'
import type { PlayerRotation } from '../setting/PlayerSettingsPanel'
import type { PictureInPictureControl } from '../usePictureInPicture'
import { usePlayerState } from '@marchen-dev/player-react'
import {
  FloatingController,
  formatTime,
  PlayerIconButton,
  TimelineScrubber,
  VolumeSlider,
  withControllerPosition,
} from '@marchen-dev/player-ui'
import { playerSettingsPanelAtom, showPlayerSettingsPanel } from '@renderer/atoms/player'
import { noticeControllerRectAtom } from '@renderer/atoms/player-toast'
import { usePlayerSettings } from '@renderer/atoms/settings/player'
import { TooltipProvider } from '@renderer/components/ui/Tooltip'
import { cn } from '@renderer/lib/utils'
import { useRemoteBuffer } from '@renderer/services/media/use-remote-transfer'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import {
  resolvePlayerControlAvailability,
  useNativeDanmaku,
  usePlaybackCommands,
  usePlaybackViewModel,
  usePlayerPortalContainer,
  usePlayerRuntime,
} from '@renderer/services/player-runtime'
import {
  usePlayerScreenshot,
  useScreenshotCard,
} from '@renderer/services/player-runtime/screenshot'
import { reconcileControllerRect } from '@renderer/services/player-runtime/screenshot/card-placement'
import { sampleHost } from '@renderer/services/sample/embed'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { recordPlayerAction } from '@renderer/services/telemetry/player-actions'
import { useAtomValue, useSetAtom } from 'jotai'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ScreenshotCard } from '../screenshot/ScreenshotCard'
import { PlayerSettingsPanel } from '../setting/PlayerSettingsPanel'
import { PlayerWindowChrome } from '../shell/PlayerWindowChrome'
import { PlayerHud } from './PlayerHud'
import { useControllerVisibility } from './useControllerVisibility'
import { usePlayerHud } from './usePlayerHud'
import { RIGHT_HOLD_RATE, usePlayerShortcuts } from './usePlayerShortcuts'

export interface PlayerControlsProps {
  showControls?: boolean
  onScrubbing?: (dragging: boolean) => void
  onClose: () => void
  capabilities: PlayerCapabilities
  playlist?: readonly PlaylistEntry[]
  onSelectPlaylist?: (entry: PlaylistEntry) => void
  onRefreshPlaylist?: () => void
  remotePreview?: boolean
  onPreview?: (time: number, signal: AbortSignal, buffered: boolean) => Promise<string>
  onPrevious?: () => void
  onNext?: () => void
  onFullscreen?: () => void
  onExitFullscreen?: () => void
  fullscreen?: boolean
  rotation?: PlayerRotation
  onRotationChange?: (rotation: PlayerRotation) => void
  pictureInPicture?: PictureInPictureControl
  /** 当前生效内核的输出 video，截图从这里取画面 */
  video?: HTMLVideoElement | null
}

export const PlayerControls = ({
  showControls = true,
  onScrubbing,
  onClose,
  capabilities,
  playlist,
  onSelectPlaylist,
  onRefreshPlaylist,
  onPreview,
  remotePreview = false,
  onPrevious,
  onNext,
  onFullscreen,
  onExitFullscreen,
  fullscreen = false,
  rotation = 0,
  onRotationChange,
  pictureInPicture,
  video = null,
}: PlayerControlsProps) => {
  const { t } = useTranslation('player')
  const controlsRef = useRef<HTMLDivElement | null>(null)
  const { setExclusionRect } = useNativeDanmaku()
  const state = usePlaybackViewModel()
  const commands = usePlaybackCommands()
  const runtime = usePlayerRuntime()
  const readPlaybackInfo = useCallback(() => runtime.playbackInfo, [runtime])
  const availability = resolvePlayerControlAvailability(capabilities)
  const volume = usePlayerState((s) => s.volume)
  const muted = usePlayerState((s) => s.muted)
  const [dragging, setDragging] = useState(false)
  const controllerDraggingRef = useRef(false)
  const onControllerDrag = useCallback((active: boolean) => {
    if (controllerDraggingRef.current !== active) {
      controllerDraggingRef.current = active
      recordPlayerAction(active ? 'controller_drag_start' : 'controller_drag_end')
    }
    setDragging(active)
  }, [])
  const [seeking, setSeeking] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [chromeHovered, setChromeHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [rightHoldActive, setRightHoldActive] = useState(false)
  const settingsPanelOpen = useAtomValue(playerSettingsPanelAtom).open
  const portalContainer = usePlayerPortalContainer()
  const [{ controllerPosition, enableMiniProgress, enableDanmaku }, setPlayerSettings] =
    usePlayerSettings()
  const hasDanmaku = usePlayerLoadingSelector(
    (loading) =>
      (loading.step === 'ready' || loading.step === 'reloading') &&
      loading.mergedComments.length > 0,
  )
  const toggleDanmaku = useCallback(() => {
    if (!hasDanmaku) return
    setPlayerSettings((current) => {
      return { ...current, enableDanmaku: !current.enableDanmaku }
    })
  }, [hasDanmaku, setPlayerSettings])

  const playing = state.status === 'playing'
  const sourceId = 'source' in state ? state.source?.id : undefined
  const { feedback, show, clear } = usePlayerHud(sourceId)
  const currentTime = getCurrentTime(state)
  const duration =
    'duration' in state ? state.duration : (runtime.player.getSnapshot().duration ?? 0)
  const rate = 'rate' in state ? state.rate : runtime.player.getSnapshot().playbackRate
  const controllerLocked =
    dragging || seeking || focused || hovered || chromeHovered || settingsPanelOpen
  // seek 期间状态会短暂变为 seeking：若会恢复播放，仍按播放中计算自动隐藏，
  // 否则键盘快进 / 快退会因"非播放态"强制唤起控制栏。
  const autoHidePlaying = playing || (state.status === 'seeking' && state.resumeAfterSeek)
  const { visible, markActivity } = useControllerVisibility({
    playing: autoHidePlaying,
    locked: controllerLocked,
    // 悬停不应阻止离窗隐藏；实际操作、面板和键盘焦点需要继续显示。
    keepVisibleOutsideWindow: dragging || seeking || focused || settingsPanelOpen,
  })

  const { buffered } = useRemoteBuffer(showControls && visible)
  const [controllerRect, setControllerRect] = useState<DOMRect | null>(null)
  const setNoticeRect = useSetAtom(noticeControllerRectAtom)
  useLayoutEffect(() => {
    setNoticeRect(showControls && visible ? controllerRect : null)
  }, [controllerRect, setNoticeRect, showControls, visible])
  useLayoutEffect(() => () => setNoticeRect(null), [setNoticeRect])
  const reportDesktopControllerRect = useCallback(
    (rect: DOMRect | null) => {
      setExclusionRect(rect)
      // 截图卡片在左下角，控制栏被拖到那里时卡片要让开
      setControllerRect((previous) => reconcileControllerRect(previous, rect))
    },
    [setExclusionRect],
  )
  const screenshot = usePlayerScreenshot({ video, containerRef: controlsRef, rotation })
  // 截图预览弹窗打开时与设置面板一样屏蔽播放器快捷键：空格、S 不能穿透到播放器
  const screenshotPreviewOpen = useScreenshotCard()?.previewOpen ?? false

  const startRightHold = useCallback(() => {
    const current = runtime.state
    if (current.status !== 'playing') return

    const { rate: previousRate, source } = current
    if (previousRate !== RIGHT_HOLD_RATE) commands.setRate(RIGHT_HOLD_RATE)
    clear()
    setRightHoldActive(true)
    return () => {
      setRightHoldActive(false)
      const latest = runtime.state
      // 内核切换可能重建同一媒体的会话。换片后由新媒体自行初始化倍速。
      if (
        previousRate !== RIGHT_HOLD_RATE &&
        'source' in latest &&
        latest.source?.id === source.id
      ) {
        commands.setRate(previousRate)
      }
    }
  }, [clear, commands, runtime])
  const toggleMuted = useCallback(() => {
    commands.setMuted(!runtime.player.getSnapshot().muted)
  }, [commands, runtime])

  const volumeDraggingRef = useRef(false)
  const rememberVolume = useCallback(
    (value: number) => {
      setPlayerSettings((current) => ({ ...current, volume: value }))
    },
    [setPlayerSettings],
  )
  const applyVolume = useCallback(
    (next: number) => {
      commands.setVolume(next)
      commands.setMuted(false)
      if (!volumeDraggingRef.current) rememberVolume(next)
    },
    [commands, rememberVolume],
  )
  const changeVolume = useCallback(
    (offset: number) => {
      const next = Math.min(1, Math.max(0, runtime.player.getSnapshot().volume + offset))
      applyVolume(next)
      show({ kind: 'volume', percent: Math.round(next * 100) })
    },
    [applyVolume, runtime, show],
  )

  const shortcutActions = useMemo(
    () => ({
      togglePlayback: commands.togglePlayback,
      seekBy: commands.seekBy,
      startRightHold,
      changeVolume,
      toggleMuted: () => {
        const snapshot = runtime.player.getSnapshot()
        toggleMuted()
        show(
          snapshot.muted
            ? { kind: 'volume', percent: Math.round(snapshot.volume * 100) }
            : { kind: 'muted' },
        )
      },
      toggleDanmaku,
      takeScreenshot: () => screenshot.take('shortcut'),
      toggleFullscreen: onFullscreen,
      exitFullscreen: onExitFullscreen,
    }),
    [
      changeVolume,
      commands,
      onExitFullscreen,
      onFullscreen,
      runtime,
      screenshot,
      show,
      startRightHold,
      toggleMuted,
      toggleDanmaku,
    ],
  )

  usePlayerShortcuts({
    rootRef: controlsRef,
    blocked: !showControls || settingsPanelOpen || screenshotPreviewOpen,
    sourceId,
    actions: shortcutActions,
  })

  if (!showControls) return <PlayerWindowChrome onClose={onClose} />
  return (
    <TooltipProvider delayDuration={350}>
      <div
        ref={controlsRef}
        data-player-controls
        data-controls-visible={visible}
        className="pointer-events-none absolute inset-0 z-40"
        onPointerDownCapture={() => setFocused(false)}
        onFocusCapture={(event) => {
          // 鼠标点击留下的焦点不能永久锁住控制器；键盘导航才保持可见。
          setFocused(event.target.matches(':focus-visible'))
          markActivity()
        }}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
        }}
      >
        <PlayerWindowChrome
          visible={visible}
          onClose={onClose}
          onHoverChange={setChromeHovered}
          screenshot={screenshot}
        />
        <FloatingController
          className={
            sampleHost
              ? 'max-[520px]:[&>div.grid]:grid-cols-[1fr_auto_auto] max-[360px]:[&>div.grid_button]:size-7'
              : undefined
          }
          label={t('controls.label')}
          dragLabel={t('controls.drag')}
          position={controllerPosition}
          onPositionChange={(position) =>
            setPlayerSettings((current) => withControllerPosition(current, position))
          }
          visible={visible}
          onDraggingChange={onControllerDrag}
          onHoverChange={setHovered}
          onRectChange={reportDesktopControllerRect}
          left={
            <>
              <PlayerIconButton
                portalContainer={portalContainer}
                label={muted ? t('controls.unmute') : t('controls.mute')}
                icon={
                  muted || volume === 0
                    ? 'icon-[mingcute--volume-mute-line]'
                    : 'icon-[mingcute--volume-line]'
                }
                active={muted}
                compact
                onClick={toggleMuted}
              />
              <VolumeSlider
                className={sampleHost ? 'max-[520px]:hidden' : undefined}
                label={t('controls.volume')}
                value={muted ? 0 : volume}
                onDraggingChange={(active) => {
                  volumeDraggingRef.current = active
                  setDragging(active)
                  if (!active) rememberVolume(runtime.player.getSnapshot().volume)
                }}
                onValueChange={applyVolume}
              />
            </>
          }
          transport={
            <>
              {availability.transport === 'playlist' && (
                <PlayerIconButton
                  portalContainer={portalContainer}
                  label={t('controls.previous')}
                  icon="icon-[mingcute--skip-previous-line]"
                  className="[&>i]:text-lg"
                  disabled={!onPrevious}
                  compact
                  onClick={onPrevious}
                />
              )}
              <PlayerIconButton
                portalContainer={portalContainer}
                className={cn('[&>i]:text-lg', sampleHost && 'max-[440px]:hidden')}
                label={t('controls.back')}
                icon="icon-[mingcute--rewind-backward-5-line]"
                compact
                onClick={() => commands.seekBy(-5)}
              />
              <PlayerIconButton
                portalContainer={portalContainer}
                label={playing ? t('controls.pause') : t('controls.play')}
                icon={playing ? 'icon-[mingcute--pause-fill]' : 'icon-[mingcute--play-fill]'}
                className="size-9 bg-transparent text-white hover:bg-white/10 [&>i]:text-[1.9rem]"
                onClick={commands.togglePlayback}
              />
              <PlayerIconButton
                portalContainer={portalContainer}
                className={cn('[&>i]:text-lg', sampleHost && 'max-[440px]:hidden')}
                label={t('controls.forward')}
                icon="icon-[mingcute--rewind-forward-5-line]"
                compact
                onClick={() => commands.seekBy(5)}
              />
              {availability.transport === 'playlist' && (
                <PlayerIconButton
                  portalContainer={portalContainer}
                  label={t('controls.next')}
                  icon="icon-[mingcute--skip-forward-line]"
                  className="[&>i]:text-lg"
                  disabled={!onNext}
                  compact
                  onClick={onNext}
                />
              )}
            </>
          }
          tools={
            <>
              <PlayerIconButton
                portalContainer={portalContainer}
                label={
                  !hasDanmaku
                    ? t('controls.noDanmaku')
                    : enableDanmaku
                      ? t('controls.hideDanmaku')
                      : t('controls.showDanmaku')
                }
                icon={
                  enableDanmaku
                    ? 'icon-[mingcute--danmaku-on-line]'
                    : 'icon-[mingcute--danmaku-off-line]'
                }
                aria-pressed={hasDanmaku && enableDanmaku}
                aria-disabled={!hasDanmaku}
                aria-keyshortcuts="D"
                className={!hasDanmaku ? 'opacity-35' : !enableDanmaku ? 'opacity-70' : undefined}
                compact
                onClick={toggleDanmaku}
              />
              <PlayerIconButton
                portalContainer={portalContainer}
                label={t('controls.settings')}
                icon="icon-[mingcute--settings-3-line]"
                compact
                onClick={() => showPlayerSettingsPanel('playback')}
              />
              {availability.fullscreen && (
                <PlayerIconButton
                  portalContainer={portalContainer}
                  label={fullscreen ? t('controls.exitFullscreen') : t('controls.fullscreen')}
                  icon={
                    fullscreen
                      ? 'icon-[mingcute--fullscreen-exit-line]'
                      : 'icon-[mingcute--fullscreen-line]'
                  }
                  disabled={!onFullscreen}
                  compact
                  onClick={onFullscreen}
                />
              )}
            </>
          }
          timeline={
            <>
              <time className="w-12 shrink-0 text-right text-xs font-medium text-white/95 tabular-nums">
                {formatTime(currentTime)}
              </time>
              <TimelineScrubber
                buffered={buffered}
                remotePreview={remotePreview}
                label={t('controls.progress')}
                onPreview={state.status === 'seeking' ? undefined : onPreview}
                currentTime={currentTime}
                duration={duration}
                beginScrub={runtime.beginScrub}
                onSeek={commands.seek}
                onSeekingChange={(value) => {
                  setSeeking(value)
                  onScrubbing?.(value)
                }}
              />
              <time className="w-12 shrink-0 text-xs font-medium text-white/95 tabular-nums">
                {formatTime(duration)}
              </time>
            </>
          }
        />
        <PlayerSettingsPanel
          capabilities={capabilities}
          playlist={playlist}
          onSelectPlaylist={onSelectPlaylist}
          onRefreshPlaylist={onRefreshPlaylist}
          playbackInfo={runtime.presentation}
          readPlaybackInfo={readPlaybackInfo}
          rate={rate}
          rotation={rotation}
          onRateChange={(nextRate) => {
            captureFeatureUsed('playback_rate', 'change', nextRate)
            commands.setRate(nextRate)
          }}
          onRotationChange={onRotationChange ?? (() => {})}
          pictureInPicture={pictureInPicture}
        />
        <ScreenshotCard containerRef={controlsRef} controllerRect={controllerRect} />
        <PlayerHud value={rightHoldActive ? { kind: 'rate', rate: RIGHT_HOLD_RATE } : feedback} />
        {enableMiniProgress && playing && duration > 0 && (
          <div
            data-player-mini-progress
            aria-hidden
            className={cn(
              'pointer-events-none absolute inset-x-0 bottom-0 flex h-0.5 shadow-[0_-1px_2px_rgb(0_0_0/20%)] transition-opacity duration-200 ease-out after:flex-1 after:bg-white/8 motion-reduce:transition-none',
              visible ? 'opacity-0' : 'opacity-100',
            )}
          >
            <span
              className="block h-full rounded-r-full bg-white/55"
              style={{ width: `${Math.min(100, Math.max(0, (currentTime / duration) * 100))}%` }}
            />
          </div>
        )}
      </div>
    </TooltipProvider>
  )
}

const getCurrentTime = (state: ReturnType<typeof usePlaybackViewModel>): number => {
  if ('currentTime' in state) return state.currentTime
  if (state.status === 'seeking') return state.targetTime
  if (state.status === 'ended') return state.duration
  return 0
}
