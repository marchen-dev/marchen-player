import type { ActualEngine, Engine, OpenOptions, PlayerErrorCode } from '@marchen-dev/player'
import { ByteSourceError, PlayerError as SDKPlayerError } from '@marchen-dev/player'
import { usePlayer } from '@marchen-dev/player-react'
import { UserError } from '@marchen-dev/shared/errors'
import { isSampleKind } from '@marchen-dev/shared/media'
import { RemoteMediaError } from '@marchen-dev/shared/media/remote'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { jotaiStore } from '@renderer/atoms/store'
import { db } from '@renderer/database/db'
import { ipcClient } from '@renderer/lib/client'
import { describeError } from '@renderer/lib/errors'
import { t } from '@renderer/lib/i18n'
import { resumeTime } from '@renderer/services/history/progress'
import { usePlayerLoadingSelector } from '@renderer/services/player-loading/hooks'
import { restoreAudioPreference } from '@renderer/services/player-runtime/audio-preference'
import { getCompatSupport } from '@renderer/services/player-runtime/compat-support'
import {
  probePlaybackTracks,
  readFormatDiagnostics,
} from '@renderer/services/player-runtime/format-probe'
import { openPlaybackResource } from '@renderer/services/player-runtime/platform/media-resource'
import { sampleHost } from '@renderer/services/sample/embed'
import { SAMPLE_PREVIEW_SECONDS } from '@renderer/services/sample/manifest'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { PlaybackTelemetryObserver } from '@renderer/services/telemetry/playback-observer'
import { recordPlayerAction } from '@renderer/services/telemetry/player-actions'
import { getPlayerOperationId } from '@renderer/services/telemetry/player-loading-observer'
import { useEffect, useRef, useState } from 'react'
import { toMediaInput } from '../platform/sdk-source'
import { canRenewSource, rebufferSeconds } from '../status/recovery-policy'
import { appTrack, commandError, PlayerRuntime, wantsPlayback } from './runtime'

/** 同一个逻辑文件只拥有一个 SDK 会话。重新匹配弹幕不改变文件的所有权。 */
export function usePlayerSession() {
  const player = usePlayer()
  const prepared = usePlayerLoadingSelector((state) =>
    state.step === 'ready' || state.step === 'reloading' ? state.video : null,
  )
  const id = prepared ? `${prepared.hash}:${prepared.source.kind}` : null
  const latestRef = useRef(prepared)
  latestRef.current = prepared
  const [runtime, setRuntime] = useState<PlayerRuntime | null>(null)
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  useEffect(() => {
    const media = latestRef.current
    if (!player || !media || !id) return
    const settings = jotaiStore.get(playerSettingAtom)
    // 打开媒体前恢复，避免首帧按默认音量播放。
    player.setVolume(settings.volume)
    const session = new PlayerRuntime(player, id, media.name)
    const lifetime = new AbortController()
    const { signal } = lifetime
    const observer = new PlaybackTelemetryObserver(
      getPlayerOperationId(media.hash) ?? crypto.randomUUID(),
    )
    const embeddedSample = Boolean(sampleHost) && isSampleKind(media.source)
    const supports = getCompatSupport().supported
    let preference: Engine = settings.enginePreference ?? 'auto'
    let actual: ActualEngine | undefined
    let generation = 0
    let selection = 0
    let pending: Engine | undefined
    let failed = false
    let opening = false
    let formatUnsupported = false

    let attempt = ''
    let audioChange = false
    let switchError: string | undefined
    let failureKind: 'invalidRange' | 'changed' | undefined
    let failureMessage: string | undefined
    let renewalUsed = false
    let reconnecting = false
    let renewalPending = false
    let renewalError: Error | undefined
    function publish(error = failureMessage) {
      if (signal.aborted) return
      jotaiStore.set(playerEngineStateAtom, {
        preference,
        actual,
        pending,
        formatUnsupported,
        switching: !!pending,
        switchingAudio: audioChange,
        reconnecting,
        switchError,
        failureKind,
        selectPreference,
        retryCompat,
        error,
      })
    }
    function fail(error: unknown, code?: PlayerErrorCode, nativeCode?: number) {
      if (signal.aborted || failed || (error instanceof Error && error.name === 'AbortError'))
        return
      if (error instanceof ByteSourceError) code = error.code
      if (error instanceof RemoteMediaError && error.code === 'changed') code = 'source_changed'
      failed = true
      failureKind =
        code === 'source_changed' ? 'changed' : code === 'range' ? 'invalidRange' : undefined
      pending = undefined
      const reason =
        nativeCode === 1
          ? 'aborted'
          : code === 'source_changed'
            ? 'source-unavailable'
            : code === 'network' || code === 'range' || error instanceof RemoteMediaError
              ? 'network'
              : code === 'unsupported'
                ? 'not-supported'
                : actual
                  ? 'decode'
                  : 'source-unavailable'
      session.fail({
        code: reason,
        message: error instanceof Error ? error.message : String(error),
        recoverable: true,
        cause: error,
      })
      observer.failAttempt(reason)
      if (reason !== 'aborted')
        reportOperationalError('player', 'engine_start', error, false, {
          playback: {
            code,
            nativeCode,
            httpStatus:
              error instanceof Error && 'httpStatus' in error ? error.httpStatus : undefined,
            stage: error instanceof Error && 'stage' in error ? error.stage : undefined,
          },
        })
      failureMessage = describeError(error, t('player:engine.failed.start'))
      publish()
    }
    const unsubscribe = session.subscribe(() => {
      const info = session.presentation
      if (!failed && session.state.status === 'loading' && info && info.engine !== actual) {
        actual = info.engine
        publish()
      }
      observer.observePresentation(info)
      observer.observe(session.state)
    })
    function present(reason: string) {
      const info = session.presentation
      if (!info) return
      actual = info.engine
      observer.completeEnginePrepare(attempt, info, reason)
      publish()
      const view = player!.media
      if (view)
        void view
          .getInfo({ detailed: true })
          .then((details) => {
            if (
              !signal.aborted &&
              player!.media === view &&
              session.presentation?.engine === info.engine
            )
              session.describe(details)
          })
          .catch(async () => {
            // 帧率采样失败不能禁用内核。仅在 SDK 无法识别容器时由宿主复核。
            if (signal.aborted || player!.media !== view || info.engine !== 'native' || !media)
              return
            const basic = await view.getInfo()
            if (basic.format || signal.aborted || player!.media !== view) return
            const check = await openPlaybackResource(media.source, signal)
            try {
              const result = await probePlaybackTracks(check)
              if (result.formatError && !signal.aborted && player!.media === view) {
                formatUnsupported = true
                publish()
              }
            } finally {
              check.close()
            }
          })
          .catch((error) => {
            if (!signal.aborted) reportOperationalError('player', 'format_diagnostics', error, true)
          })
    }
    let remoteId: string | null = null
    let seekGeneration = 0
    let lastSync = -Infinity
    let advanced = false
    let startPosition = 0
    const syncBuffer = (target?: number) => {
      if (!remoteId || signal.aborted || !ipcClient) return
      const snapshot = player.getSnapshot()
      if (!snapshot.duration) return
      lastSync = performance.now()
      void ipcClient.player
        .remotePlayback({
          id: remoteId,
          intent: {
            time: target ?? snapshot.currentTime,
            duration: snapshot.duration,
            seeking: target !== undefined,
            generation: seekGeneration,
            rebufferSeconds: rebufferSeconds(
              snapshot,
              advanced &&
                target === undefined &&
                !opening &&
                !reconnecting &&
                !audioChange &&
                !pending,
            ),
          },
        })
        .catch(() => {})
    }
    const detach = [
      player.on('timeupdate', ({ currentTime }) => {
        if (!remoteId) return
        const state = player.getSnapshot()
        if (state.status === 'seeking') return
        if (state.status === 'playing' && !state.buffering && currentTime > startPosition)
          advanced = true
        if (performance.now() - lastSync >= 1000) syncBuffer()
      }),
      player.on('bufferingchange', ({ buffering }) => {
        if (remoteId && player.getSnapshot().status !== 'seeking') syncBuffer()
        if (buffering) observer.onWaiting()
        else observer.onPlaying()
      }),
      player.on('seeking', (event) => {
        if (event.reason !== 'seek') return
        advanced = false
        startPosition = event.targetTime
        seekGeneration = event.requestId
        syncBuffer(event.targetTime)
        recordPlayerAction('seek', event.targetTime)
        const snapshot = player.getSnapshot()
        observer.onSeeking(
          event,
          media.source.kind === 'provider-item' ? media.source.provider : media.source.kind,
          snapshot.engine === 'native' ? snapshot.buffered : undefined,
        )
      }),
      player.on('seekend', (event) => {
        if (event.requestId === seekGeneration) syncBuffer()
        observer.onSeekEnd(event)
      }),
      player.on('opening', () => {
        actual = player.getSnapshot().engine ?? undefined
        setVideo(player.getVideoElement())
        publish()
      }),
      player.on('surfacechange', (e) => setVideo(e.video)),
      player.on('error', (e) => {
        if (signal.aborted) return
        const cause = Object.assign(new Error(e.message), e)
        if (!pending && canRenewSource(media.source.kind, e, renewalUsed)) {
          renewalUsed = true
          reconnecting = true
          renewalPending = true
          renewalError = cause
          publish()
          if (!opening) void renew()
          return
        }
        fail(cause, e.code, e.nativeCode)
      }),
      player.on('ready', ({ engineFallback: fallback }) => {
        advanced = false
        startPosition = player.getSnapshot().currentTime
        syncBuffer()
        present(
          fallback ??
            (preference === 'auto'
              ? player.getSnapshot().engine === 'compat'
                ? 'native-incompatible'
                : 'native-trial'
              : 'preference'),
        )
        if (fallback && actual === 'compat')
          observer.engineChanged({
            from: 'native',
            to: 'compat',
            trigger: 'automatic',
            result: 'success',
            committed_preference: preference,
          })
      }),
      player.on('enginechange', (e) => {
        if (e.reason !== 'manual') {
          attempt = observer.beginPrepare(++generation, e.engine)
          observer.engineChanged({
            from: e.previousEngine,
            to: e.engine,
            trigger: e.reason === 'audio-switch' ? 'audio-track' : 'automatic',
            result: 'success',
            committed_preference: preference,
          })
        }
        present(
          e.reason === 'manual'
            ? 'preference'
            : e.reason === 'audio-switch'
              ? 'audio-track'
              : 'native-decode-failed',
        )
      }),
    ]
    async function selectPreference(next: Engine) {
      if (
        !player ||
        signal.aborted ||
        audioChange ||
        !player.getSnapshot().canPlay ||
        ((!supports || formatUnsupported) && next === 'compat')
      )
        return
      const token = ++selection
      const from = actual
      switchError = undefined
      pending = next
      publish()
      attempt = observer.beginPrepare(++generation, next === 'auto' ? undefined : next)
      try {
        await player.setEngine(next)
        if (signal.aborted || token !== selection) return
        preference = next
        jotaiStore.set(playerSettingAtom, (s) => ({ ...s, enginePreference: next }))
        if (session.presentation)
          observer.completeEnginePrepare(attempt, session.presentation, 'preference')
        observer.engineChanged({
          from,
          to: actual ?? 'native',
          trigger: 'settings',
          result: 'success',
          requested_preference: next,
          committed_preference: preference,
        })
      } catch (error) {
        if (signal.aborted || token !== selection) return
        observer.engineChanged({
          from,
          to: next === 'auto' ? (actual ?? 'native') : next,
          trigger: 'settings',
          result: 'failed',
          requested_preference: next,
          committed_preference: preference,
        })
        commandError(error)
        if (!failed) switchError = describeError(error, t('player:engine.failed.switch'))
      } finally {
        if (token === selection && !signal.aborted) {
          pending = undefined
          publish()
        }
      }
    }
    session.onSelect = async (trackId) => {
      const track = session.audioTracks.tracks.find((t) => t.id === trackId)
      if (!track || signal.aborted || pending) return
      const token = ++selection
      audioChange = true
      publish()
      try {
        await player.audio.select(`audio-${trackId}`)
        if (signal.aborted || token !== selection || session.audioTracks.selectedId !== trackId)
          return
        if (!isSampleKind(media.source)) await db.history.update(media.hash, { audioTrack: track })
      } catch (error) {
        if (!signal.aborted && token === selection) commandError(error)
        if (error instanceof SDKPlayerError) {
          if (error.code === 'empty_audio')
            throw new UserError('playback.empty_audio', '该音轨没有音频数据')
          if (error.code === 'unverified_audio')
            throw new UserError('playback.unverified_audio', '暂时无法确认该音轨有音频数据，请重试')
        }
        throw error
      } finally {
        if (token === selection) {
          audioChange = false
          publish()
        }
      }
    }
    async function renew() {
      if (signal.aborted || !renewalPending) return
      renewalPending = false
      try {
        await open(false, true)
        if (!failed && !signal.aborted && renewalError)
          reportOperationalError('player', 'engine_start', renewalError, true)
      } finally {
        renewalError = undefined
        reconnecting = false
        publish()
      }
    }
    async function open(retry: boolean, renewing = false) {
      if (!media || !player || signal.aborted) return
      failed = false
      failureKind = undefined
      failureMessage = undefined
      switchError = undefined
      opening = true
      publish()
      const prev = session.lastSnapshot
      attempt = observer.beginPrepare(++generation, retry ? 'compat' : undefined)
      let resource: Awaited<ReturnType<typeof openPlaybackResource>> | undefined
      let transferred = false
      try {
        const history = await db.history.get(media.hash)
        signal.throwIfAborted()
        resource = await openPlaybackResource(
          media.source,
          signal,
          renewing ? 'renew' : retry ? 'retry' : true,
        )
        remoteId = resource.remoteLeaseId
        signal.throwIfAborted()
        formatUnsupported = false
        const engine = retry ? 'compat' : supports ? preference : 'native'
        let audio: string | undefined
        let resolveAudio: OpenOptions['resolveAudio']
        if (
          (retry || (renewing && prev.engine === 'compat' && engine !== 'native')) &&
          prev.canPlay
        )
          audio = prev.audioTrackId ?? undefined
        else if (history?.audioTrack && engine !== 'native') {
          resolveAudio = (tracks, primary) => {
            const primaryId = Number(primary.replace(/^audio-/, ''))
            const saved = restoreAudioPreference(
              tracks.map(appTrack),
              history.audioTrack,
              primaryId,
            )
            if (saved !== undefined && saved !== primaryId) audio = `audio-${saved}`
            return audio
          }
        }
        signal.throwIfAborted()
        const initialTime = embeddedSample
          ? SAMPLE_PREVIEW_SECONDS
          : media.startFromBeginning
            ? 0
            : resumeTime(history)
        const startTime =
          (retry || renewing) && prev.canPlay ? (prev.seekTarget ?? prev.currentTime) : initialTime
        const input = toMediaInput(media.source, resource)

        await player.open(input, {
          signal,
          ...(audio && engine !== 'native'
            ? { engine, audio: { id: audio } }
            : { engine, ...(resolveAudio && { resolveAudio }) }),
          startTime,
          probe: 'always',
          discoverEmbeddedSubtitles: false,
        })
        transferred = true
        signal.throwIfAborted()
        if ((!retry && !renewing) || !prev.canPlay || wantsPlayback(prev))
          await session.start(embeddedSample)
      } catch (error) {
        if (renewalPending) return
        if (
          !signal.aborted &&
          !failed &&
          resource &&
          !(error instanceof Error && error.name === 'AbortError')
        ) {
          const detail = await readFormatDiagnostics(resource, media.name)
          if (!signal.aborted)
            reportOperationalError('player', 'prepare_source', error, false, { media: detail })
        }
        fail(error)
      } finally {
        opening = false
        if (!transferred) resource?.close()
        if (renewalPending) void renew()
      }
    }
    async function retryCompat() {
      if (!supports || formatUnsupported || pending || opening || signal.aborted) return
      pending = 'compat'
      const from = actual
      publish()
      await open(true)
      if (signal.aborted) return
      pending = undefined
      observer.engineChanged({
        from,
        to: 'compat',
        trigger: 'retry',
        result: failed ? 'failed' : 'success',
        committed_preference: preference,
      })
      publish()
    }
    const focus = () => {
      if (!document.hidden) session.retryBlockedAutoplay()
    }
    window.addEventListener('focus', focus)
    document.addEventListener('visibilitychange', focus)
    setRuntime(session)
    publish()
    void open(false)
    return () => {
      window.removeEventListener('focus', focus)
      document.removeEventListener('visibilitychange', focus)
      lifetime.abort()
      for (const off of detach) off()
      unsubscribe()
      session.destroy()
      observer.finish('source_changed')
      jotaiStore.set(playerEngineStateAtom, null)
      void player.close()
      setVideo(null)
      setRuntime(null)
    }
  }, [player, id])
  return { runtime: runtime?.logicalId === id ? runtime : null, video }
}
