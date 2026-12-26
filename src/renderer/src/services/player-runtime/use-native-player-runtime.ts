import type { MediaAudioTrack, PlaybackMediaRestoreState } from '@marchen/playback-core'
import type { EnginePreference, PlayerEngine } from './engine-policy'
import type { PlaybackResource } from './platform/media-resource'
import { isSampleKind, isStreamedKind } from '@marchen/shared/media'
import { REMOTE_LIMITS, RemoteMediaError } from '@marchen/shared/media/remote'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { jotaiStore } from '@renderer/atoms/store'
import { toast } from '@renderer/components/ui/toast/use-toast'
import { db } from '@renderer/database/db'
import { describeError } from '@renderer/lib/errors'
import { t } from '@renderer/lib/i18n'
import { usePlayerLoadingState } from '@renderer/services/player-loading/hooks'
import { sampleHost } from '@renderer/services/sample/embed'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { PlaybackTelemetryObserver } from '@renderer/services/telemetry/playback-observer'
import { recordPlayerAction } from '@renderer/services/telemetry/player-actions'
import { getPlayerOperationId } from '@renderer/services/telemetry/player-loading-observer'
import { useEffect, useRef, useState } from 'react'
import { CompatMediaAdapter } from '../media/compat/media-adapter'
import { VideoFramePresenter } from '../media/compat/video-frame-presenter'
import { SAMPLE_PREVIEW_SECONDS } from '../sample/manifest'
import { HtmlVideoMediaAdapter } from './adapters'
import { DualMediaAdapter } from './adapters/dual-media-adapter'
import { restoreAudioPreference } from './audio-preference'
import { AudioProbe, probeNativeAudioFallback, requireAudioData } from './audio-probe'
import { defaultAudioTrackLabel } from './audio-track-label'
import { waitForBrowserFirstFrame } from './browser-playback-readiness'
import { getCompatSupport } from './compat-support'
import {
  assertNativeVideoSupport,
  canFallbackToCompat,
  choosePlaybackEngine,
} from './engine-policy'
import { probePlaybackTracks, readFormatDiagnostics } from './format-probe'
import { isCompleted } from './history/playback-history-adapter'
import { openPlaybackResource } from './platform/media-resource'
import { PlayerRuntime } from './runtime'

/** 影片与业务 Runtime 跨内核切换保持稳定；原文件授权由逻辑加载持有。 */
export const useNativePlayerRuntime = (
  video: HTMLVideoElement | null,
  compatVideo: HTMLVideoElement | null,
): PlayerRuntime | null => {
  const loading = usePlayerLoadingState()
  const prepared = loading.step === 'ready' || loading.step === 'reloading' ? loading.video : null
  const active = Boolean(prepared)
  const logicalId = prepared ? `${prepared.hash}:${prepared.source.kind}` : null
  const preparedRef = useRef(prepared)
  preparedRef.current = prepared
  const [runtime, setRuntime] = useState<PlayerRuntime | null>(null)
  const bindingRef = useRef<{
    runtime: PlayerRuntime
    adapter: DualMediaAdapter
    resource?: PlaybackResource
    audioTrackId?: number
  } | null>(null)

  useEffect(() => {
    if (!video || !compatVideo || !active) return
    const adapter = new DualMediaAdapter(
      (engine) =>
        engine === 'native'
          ? new HtmlVideoMediaAdapter(video, isStreamedKind(preparedRef.current?.source))
          : new CompatMediaAdapter(new VideoFramePresenter(compatVideo), async (id) => {
              const resource = bindingRef.current?.resource
              if (!resource || resource.id !== id) throw new Error('媒体来源已关闭')
              return { ...resource.compat(), audioTrackId: bindingRef.current?.audioTrackId }
            }),
      (engine) => {
        video.hidden = engine === 'compat'
        compatVideo.hidden = engine !== 'compat'
      },
      () => bindingRef.current?.resource?.metadata.videoFrameRate,
    )
    const next = new PlayerRuntime(adapter)
    bindingRef.current = { runtime: next, adapter }
    setRuntime(next)
    const retry = () => {
      if (!document.hidden) next.retryBlockedAutoplay()
    }
    window.addEventListener('focus', retry)
    const visibility = () => {
      // 全屏过渡、切换 macOS 桌面也会触发 hidden，不代表用户请求暂停。
      if (!document.hidden) retry()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.removeEventListener('focus', retry)
      document.removeEventListener('visibilitychange', visibility)
      next.destroy()
      if (bindingRef.current?.runtime === next) {
        bindingRef.current.resource?.close()
        bindingRef.current = null
      }
      setRuntime((current) => (current === next ? null : current))
    }
  }, [active, compatVideo, video])

  useEffect(() => {
    const media = preparedRef.current
    const current = bindingRef.current
    if (!runtime || !logicalId || !media || !current || current.runtime !== runtime || !video)
      return
    const controller = new AbortController()
    let attemptController = new AbortController()
    let generation = 0
    let fallbackAttempted = false
    let actual: PlayerEngine = 'native'
    const embeddedSample = Boolean(sampleHost) && isSampleKind(media.source)
    const compatSupport = getCompatSupport()
    let preference = jotaiStore.get(playerSettingAtom).enginePreference ?? 'auto'
    if (!compatSupport.supported && preference === 'compat') preference = 'auto'
    // 示例视频是浏览器都能原生播放的 H.264：用户偏好兼容内核时也按自动处理，原生失败仍会回退兼容内核
    if (isSampleKind(media.source) && preference === 'compat') preference = 'auto'
    let userIntent = 0
    let pendingRestore: PlaybackMediaRestoreState | undefined
    let activeRestore: PlaybackMediaRestoreState | undefined
    let failedRestore: PlaybackMediaRestoreState | undefined
    let pendingPreference: EnginePreference | undefined
    let pendingPrevious: PlayerEngine | undefined
    let finishInitial = () => {}
    const initialReady = new Promise<void>((resolve) => {
      finishInitial = resolve
    })
    let resource: PlaybackResource | undefined
    let formatError: Error | undefined
    const canUseCompat = () => compatSupport.supported && !formatError
    let audioTracks: MediaAudioTrack[] = []
    let primaryAudioTrackId: number | undefined
    let audioSelection = 0
    let manualProbe: AudioProbe | undefined
    let notice: ReturnType<typeof toast> | undefined
    const notify = (title: string, error = false, loading = false) => {
      const props = {
        title,
        variant: error ? ('destructive' as const) : ('default' as const),
        duration: loading ? Infinity : 4000,
        open: true,
      }
      if (notice) notice.update({ ...props, id: notice.id })
      else notice = toast(props)
    }
    const observer = new PlaybackTelemetryObserver(
      getPlayerOperationId(media.hash) ?? crypto.randomUUID(),
    )
    let buffering = false
    const unsubscribe = runtime.subscribe(() => {
      observer.observePresentation(runtime.presentation)
      observer.observe(
        runtime.state,
        media.source.kind === 'provider-item' ? media.source.provider : media.source.kind,
        runtime.state.status === 'seeking' && actual === 'native'
          ? runtime.clock.snapshot().buffered
          : undefined,
      )
      const next = runtime.presentation?.buffering ?? false
      if (next !== buffering) {
        buffering = next
        if (next) observer.onWaiting()
        else observer.onPlaying()
      }
    })

    const activate = async (
      engine: PlayerEngine,
      state: PlaybackMediaRestoreState,
      reason: string,
    ) => {
      if (engine === 'compat' && !compatSupport.supported) throw new Error(compatSupport.reason)
      if (!resource || controller.signal.aborted)
        throw new DOMException('媒体来源已关闭', 'AbortError')
      attemptController.abort()
      attemptController = new AbortController()
      const signal = AbortSignal.any([controller.signal, attemptController.signal])
      const token = ++generation
      observer.observePresentation(runtime.presentation)
      const attemptId = observer.beginPrepare(token, engine)
      if (engine === 'native' && !compatSupport.supported && !formatError) {
        await assertNativeVideoSupport(resource, (mime) => video.canPlayType(mime))
        signal.throwIfAborted()
        if (token !== generation) throw new DOMException('媒体来源已变化', 'AbortError')
      }
      actual = engine
      activeRestore = state
      const muteDuringProbe = engine === 'native' && !canUseCompat() && !embeddedSample
      runtime.load({
        ...(engine === 'compat'
          ? { engine, resourceId: resource.id }
          : { engine, url: resource.url }),
        id: logicalId,
        title: media.name,
        startTime: state.currentTime,
        autoplay: !state.paused,
      })
      runtime.restoreCommands(() => {
        runtime.commands.setVolume(state.volume)
        runtime.commands.setMuted(muteDuringProbe || state.muted)
        runtime.commands.setRate(state.rate)
      })
      // 原生回执必须在可能同步出现首帧之前注册；兼容内核 ready 包含当前代次的实际呈现。
      let firstFrame =
        engine === 'compat' ? current.adapter.waitForPlayableData() : Promise.resolve()
      void firstFrame.catch(() => {})
      try {
        if (engine === 'native' && current.audioTrackId !== primaryAudioTrackId)
          throw new Error('原生内核无法保留所选音轨，请使用兼容内核')
        await current.adapter.waitForPlayableData()
        signal.throwIfAborted()
        if (engine === 'native') {
          // 非零恢复必须等待目标 seek 的真实画面，初始位置首帧不能替代。
          firstFrame =
            state.currentTime <= 0 && runtime.presentation?.firstFrame
              ? Promise.resolve()
              : waitForBrowserFirstFrame(video, {
                  deadlineMs: isStreamedKind(media.source) ? REMOTE_LIMITS.playbackTimeout : 8000,
                  signal,
                })
          void firstFrame.catch(() => {})
          if (state.currentTime > 0)
            runtime.restoreCommands(() => runtime.commands.seek(state.currentTime))
        }
        if (!state.paused) await runtime.restoreCommands(() => runtime.commands.play())
        // 官网点击后才创建播放器。有声起播被浏览器拦截时，仅在初次加载静音重试一次。
        if (
          embeddedSample &&
          token === 1 &&
          !signal.aborted &&
          !state.paused &&
          !state.muted &&
          runtime.shouldRetryAutoplay
        ) {
          state.muted = true
          await runtime.restoreCommands(() => {
            runtime.commands.setMuted(true)
            return runtime.commands.play()
          })
        }
        await firstFrame
        signal.throwIfAborted()
        if (muteDuringProbe) runtime.restoreCommands(() => runtime.commands.setMuted(state.muted))
        if (token !== generation) throw new DOMException('内核切换已取消', 'AbortError')
        if (runtime.presentation)
          observer.completeEnginePrepare(attemptId, runtime.presentation, reason)
        if (engine === 'compat') {
          const selected = current.adapter.getAudioTracks().selectedId
          // 自动回退仅限本次会话，不能把回退结果写成用户的手动偏好。
          if (selected !== undefined && selected !== current.audioTrackId) {
            const empty = current.adapter
              .getAudioTracks()
              .tracks.find((item) => item.id === current.audioTrackId)?.empty
            current.audioTrackId = selected
            notify(empty ? t('player:audio.emptyFallback') : t('player:audio.probeFallback'))
          } else {
            notify(
              reason === 'native-incompatible' || reason === 'preference'
                ? t('player:engine.usingCompat')
                : t('player:engine.switchedToCompat'),
            )
          }
        }
      } catch (error) {
        if (signal.aborted || token !== generation)
          throw new DOMException('内核切换已取消', 'AbortError')
        failedRestore = { ...state }
        // 手动失败还会尝试恢复旧内核，此处不结束整次观看汇总。
        runtime.fail({
          code: error instanceof RemoteMediaError ? 'network' : 'decode',
          message: error instanceof Error ? error.message : '内核启动失败',
          recoverable: true,
        })
        if (reason !== 'native-format-fallback')
          reportOperationalError('player', 'engine_start', error)
        throw error
      } finally {
        if (token === generation) activeRestore = undefined
      }
    }

    const publish = (
      extra: { pending?: EnginePreference; switching?: boolean; error?: string } = {},
    ) => {
      if (controller.signal.aborted) return
      jotaiStore.set(playerEngineStateAtom, {
        preference,
        formatUnsupported: !!formatError,
        actual: resource && (!formatError || generation > 0) ? actual : undefined,
        switching: false,
        selectPreference,
        retryCompat,
        ...extra,
      })
    }
    const selectPreference = async (next: EnginePreference) => {
      if (next === 'compat' && !canUseCompat()) return
      const intent = ++userIntent
      pendingPreference = next
      publish({ pending: next, switching: true })
      await initialReady
      if (!resource || controller.signal.aborted || intent !== userIntent) return
      if (next === 'compat' && !canUseCompat()) {
        pendingPreference = undefined
        return
      }
      pendingPrevious ??= actual
      const previous = pendingPrevious
      pendingRestore ??= { ...runtime.clock.snapshot() }
      const state = pendingRestore
      attemptController.abort()
      runtime.restoreCommands(() => runtime.commands.pause())
      publish({ pending: next, switching: true })
      try {
        const engine = await choosePlaybackEngine(
          next,
          resource,
          (mime) => video.canPlayType(mime),
          current.audioTrackId,
          canUseCompat(),
        )
        if (intent !== userIntent || controller.signal.aborted) return
        await activate(engine, state, 'settings')
        if (intent !== userIntent || controller.signal.aborted) return
        preference = next
        jotaiStore.set(playerSettingAtom, (settings) => ({ ...settings, enginePreference: next }))
        observer.engineChanged({
          from: previous,
          to: actual,
          trigger: 'settings',
          result: 'success',
          requested_preference: next,
          committed_preference: preference,
        })
        pendingRestore = undefined
        pendingPrevious = undefined
        pendingPreference = undefined
        publish()
      } catch (error) {
        if (intent !== userIntent || controller.signal.aborted) return
        try {
          await activate(previous, state, 'restore')
          observer.engineChanged({
            to: previous,
            trigger: 'restore',
            result: 'success',
            committed_preference: preference,
          })
        } catch {
          if (intent === userIntent) {
            observer.failAttempt('engine-restore-failed')
            observer.engineChanged({
              to: previous,
              trigger: 'restore',
              result: 'failed',
              committed_preference: preference,
            })
          }
        }
        if (intent !== userIntent || controller.signal.aborted) return
        observer.engineChanged({
          from: previous,
          to: next === 'auto' ? actual : next,
          trigger: 'settings',
          result: 'failed',
          requested_preference: next,
          committed_preference: preference,
        })
        pendingRestore = undefined
        pendingPrevious = undefined
        pendingPreference = undefined
        publish({ error: describeError(error, t('player:engine.failed.switch')) })
      }
    }
    const retryCompat = async () => {
      if (!canUseCompat()) return
      const intent = ++userIntent
      fallbackAttempted = true
      const from = actual
      publish({ switching: true })
      try {
        await activate('compat', failedRestore ?? { ...runtime.clock.snapshot() }, 'retry')
        if (intent === userIntent) {
          observer.engineChanged({
            from,
            to: 'compat',
            trigger: 'retry',
            result: 'success',
            committed_preference: preference,
          })
          publish()
        }
      } catch (error) {
        if (intent === userIntent) {
          observer.engineChanged({
            from,
            to: 'compat',
            trigger: 'retry',
            result: 'failed',
            committed_preference: preference,
          })
          publish({ error: describeError(error, t('player:engine.failed.compatStart')) })
        }
      }
    }
    runtime.onCommand((command) => {
      if (command.type === 'seek') recordPlayerAction('seek', command.time)
      if (command.type === 'rate') recordPlayerAction('rate', command.rate)
      if (command.type === 'play' || command.type === 'pause') recordPlayerAction(command.type)
      const state = activeRestore ?? pendingRestore
      if (!state) return
      if (command.type === 'pause' || command.type === 'play')
        state.paused = command.type === 'pause'
      if (command.type === 'volume') state.volume = command.volume
      if (command.type === 'muted') state.muted = command.muted
      if (command.type === 'seek' || command.type === 'rate') {
        if (command.type === 'seek') state.currentTime = command.time
        else state.rate = command.rate
        const nextPreference = pendingPreference
        const intent = ++userIntent
        // 当前公开命令先完成，再取消旧 attempt；迟到首帧不能提交旧位置或偏好。
        queueMicrotask(() => {
          if (controller.signal.aborted || intent !== userIntent) return
          if (nextPreference) void selectPreference(nextPreference)
          else
            void activate(actual, state, 'user-command')
              .then(() => publish())
              .catch((error) => {
                if (intent === userIntent && !controller.signal.aborted)
                  publish({ error: describeError(error, t('player:engine.failed.restore')) })
              })
        })
      }
    })
    runtime.setAudioControl({
      getTracks: () => {
        const active = current.adapter.getAudioTracks()
        return {
          tracks: actual === 'compat' && active.tracks.length ? active.tracks : audioTracks,
          selectedId: active.selectedId ?? current.audioTrackId,
        }
      },
      select: async (id) => {
        const selection = ++audioSelection
        manualProbe?.cancel()
        const track = audioTracks.find((track) => track.id === id)
        if (!track) throw new Error('音轨已变化或不存在')
        if (actual === 'native' && preference === 'native')
          throw new Error('H5 内核无法切换音轨，请先将播放内核设为自动或兼容')
        // 原生切换到兼容内核会销毁旧播放器，先确认目标音轨可读。
        if (actual === 'native' && resource) {
          const lease = resource.acquire()
          const probe = new AudioProbe(lease.source, isStreamedKind(media.source))
          manualProbe = probe
          try {
            const status = await probe.check(id)
            if (controller.signal.aborted || selection !== audioSelection || actual !== 'native')
              throw new DOMException('音轨切换已取消', 'AbortError')
            if (status === 'empty') track.empty = true
            requireAudioData(status)
          } finally {
            if (manualProbe === probe) manualProbe = undefined
            lease.release()
          }
        }
        const previousAudioTrackId =
          current.adapter.getAudioTracks().selectedId ?? current.audioTrackId
        const from = actual
        const restore = { ...runtime.clock.snapshot() }
        current.audioTrackId = id
        try {
          if (actual === 'compat') await current.adapter.selectAudioTrack(id)
          else await activate('compat', restore, 'audio-track')
        } catch (error) {
          if (!controller.signal.aborted && selection === audioSelection) {
            current.audioTrackId = previousAudioTrackId
            if (from !== 'compat') {
              if (
                actual === 'compat' &&
                !(error instanceof DOMException && error.name === 'AbortError')
              )
                await activate(from, restore, 'restore')
              observer.engineChanged({
                from,
                to: 'compat',
                trigger: 'audio-track',
                result: 'failed',
                committed_preference: preference,
              })
            }
          }
          throw error
        }
        if (controller.signal.aborted || selection !== audioSelection)
          throw new DOMException('音轨切换已取消', 'AbortError')
        if (from !== 'compat')
          observer.engineChanged({
            from,
            to: 'compat',
            trigger: 'audio-track',
            result: 'success',
            committed_preference: preference,
          })
        if (current.audioTrackId === id) await db.history.update(media.hash, { audioTrack: track })
        publish()
      },
    })
    publish({ switching: true })

    const events = current.adapter.events$.subscribe((event) => {
      if (event.type !== 'error' || controller.signal.aborted) return
      if (
        !pendingPreference &&
        !pendingRestore &&
        canFallbackToCompat(preference, actual, fallbackAttempted, event.error, canUseCompat())
      ) {
        fallbackAttempted = true
        const state = { ...(activeRestore ?? runtime.clock.snapshot()) }
        const intent = userIntent
        publish({ switching: true })
        notify(t('player:engine.switching'), false, true)
        // 先让当前会话消费 error，再进入新 attempt，避免重入覆盖新状态。
        queueMicrotask(() => {
          if (intent !== userIntent || controller.signal.aborted) return
          void activate('compat', state, 'native-decode-failed')
            .then(() => {
              if (intent === userIntent) {
                observer.engineChanged({
                  from: 'native',
                  to: 'compat',
                  trigger: 'automatic',
                  result: 'success',
                  committed_preference: preference,
                })
                publish()
              }
            })
            .catch(() => {
              if (intent === userIntent) {
                observer.engineChanged({
                  from: 'native',
                  to: 'compat',
                  trigger: 'automatic',
                  result: 'failed',
                  committed_preference: preference,
                })
                publish({ error: t('player:engine.failed.compatStart') })
              }
            })
        })
      } else {
        failedRestore = { ...(activeRestore ?? runtime.clock.snapshot()) }
        if (!pendingRestore) observer.failAttempt(event.error.code)
        publish({
          error: describeError(event.error, t('player:engine.failed.start'), {
            domain: 'playback',
          }),
        })
      }
    })

    void (async () => {
      resource = await openPlaybackResource(media.source, controller.signal, true)
      controller.signal.throwIfAborted()
      current.resource = resource
      // 远程文件先取得首帧，再进行可选的帧率采样，避免争抢启动带宽。
      if (!isStreamedKind(media.source)) void resource.metadata.readVideoFrameRate()
      const [description, history] = await Promise.all([
        probePlaybackTracks(resource),
        db.history.get(media.hash),
      ])
      controller.signal.throwIfAborted()
      if (description.formatError) {
        formatError = description.formatError
        if (preference === 'compat') throw description.formatError
        publish({ switching: true })
      }
      primaryAudioTrackId = description.primaryAudioId
      audioTracks = description.tracks
        .filter((track) => track.type === 'audio')
        .map((track) => ({
          id: track.id,
          label: track.name || defaultAudioTrackLabel(track.number),
          language: track.language,
          codec: track.codec,
          default: track.default,
          channels:
            track.config && 'numberOfChannels' in track.config ? track.config.numberOfChannels : 0,
        }))
      current.audioTrackId = restoreAudioPreference(
        audioTracks,
        history?.audioTrack,
        primaryAudioTrackId,
      )
      const nativeOnly = !canUseCompat() || preference === 'native'
      if (nativeOnly) current.audioTrackId = primaryAudioTrackId
      let engine = await choosePlaybackEngine(
        preference,
        resource,
        (type) => video.canPlayType(type),
        current.audioTrackId,
        canUseCompat(),
      )
      controller.signal.throwIfAborted()
      // 兼容内核在 Worker 内独立限额探测。
      const fallbackId =
        engine === 'native' && !formatError
          ? await probeNativeAudioFallback(
              resource,
              audioTracks,
              current.audioTrackId,
              isStreamedKind(media.source),
            )
          : undefined
      controller.signal.throwIfAborted()
      if (!nativeOnly && fallbackId !== undefined) {
        current.audioTrackId = fallbackId
        engine = 'compat'
      }
      const progress = media.startFromBeginning ? 0 : (history?.progress ?? 0)
      const finished = isCompleted(progress, history?.duration ?? 0)
      await activate(
        engine,
        {
          currentTime: embeddedSample ? SAMPLE_PREVIEW_SECONDS : finished ? 0 : progress,
          volume: 1,
          muted: false,
          rate: 1,
          paused: false,
        },
        formatError
          ? 'native-format-fallback'
          : preference === 'compat'
            ? 'preference'
            : engine === 'compat'
              ? 'native-incompatible'
              : 'native-trial',
      )
      if (fallbackId !== undefined)
        notify(nativeOnly ? t('player:audio.emptyNative') : t('player:audio.emptyFallback'))
      if (!formatError && isStreamedKind(media.source)) void resource.metadata.readVideoFrameRate()
      publish()
    })()
      .catch((error) => {
        if (
          controller.signal.aborted ||
          (error instanceof DOMException && error.name === 'AbortError')
        )
          return
        publish({ error: describeError(error, t('player:engine.failed.read')) })
        runtime.fail({
          code:
            error instanceof RemoteMediaError
              ? 'network'
              : resource
                ? 'decode'
                : 'source-unavailable',
          message: error instanceof Error ? error.message : '媒体读取失败',
          recoverable: true,
        })
        observer.failAttempt(resource ? 'engine-start-failed' : 'source-unavailable')
        if (formatError && resource) {
          const failure = formatError
          void readFormatDiagnostics(resource, media.name).then((details) => {
            if (controller.signal.aborted) return
            reportOperationalError('player', 'prepare_source', failure, false, {
              media: { ...details, native_error: error === failure ? undefined : String(error) },
            })
          })
        } else reportOperationalError('player', 'prepare_source', error)
      })
      .finally(finishInitial)

    return () => {
      runtime.onCommand(undefined)
      runtime.setAudioControl(undefined)
      jotaiStore.set(playerEngineStateAtom, null)
      events.unsubscribe()
      unsubscribe()
      controller.abort()
      finishInitial()
      attemptController.abort()
      runtime.cancel()
      resource?.close()
      if (current.resource === resource) current.resource = undefined
      if (activeRestore)
        observer.engineChanged({
          to: actual,
          trigger: pendingPreference ? 'settings' : 'automatic',
          result: 'cancelled',
          requested_preference: pendingPreference,
          committed_preference: preference,
        })
      observer.finish('source_changed')
      notice?.dismiss()
    }
  }, [logicalId, runtime, video])
  return runtime
}
