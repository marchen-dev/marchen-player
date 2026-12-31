import type { Rotation } from '@marchen-dev/player'
import type { DurableMediaSource } from '@marchen-dev/shared/media'
import type {
  PlayerRuntime,
  ResolvedSubtitleTrack,
  SubtitleCatalogPort,
  SubtitleTrackDescriptor,
} from '@renderer/services/player-runtime'
import type { PropsWithChildren } from 'react'
import type { SubtitleCapture } from '../screenshot/capture'
import { SubtitleError } from '@marchen-dev/shared/media'
import { usePlayerSettingsValue } from '@renderer/atoms/settings/player'
import { db } from '@renderer/database/db'
import { describeError } from '@renderer/lib/errors'
import { getLanguage, t } from '@renderer/lib/i18n'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { recordPlayerAction } from '@renderer/services/telemetry/player-actions'
import {
  reportBitmapSubtitleSession,
  reportSubtitleFailure,
} from '@renderer/services/telemetry/subtitles'
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { applySubtitleLayout, computeSubtitleLayout, createSubtitleCanvas } from './canvas-layout'
import { LibassSubtitleAdapter } from './libass-subtitle-adapter'
import { PgsSubtitleAdapter } from './pgs-subtitle-adapter'
import {
  allocateExternalHistoryId,
  resolveTrackHistoryId,
  selectPreferredSubtitleTrack,
  selectRemoteSubtitleTrack,
} from './preferences'
import { embeddedSubtitlesAvailable } from './source-policy'
import { SubtitleRenderers } from './subtitle-renderers'

export interface SubtitleTrackOption extends SubtitleTrackDescriptor {
  historyId: number
}

interface NativeSubtitleContextValue {
  tracks: ReadonlyArray<SubtitleTrackOption>
  selectedId: string
  timeOffset: number
  loading: boolean
  embeddedSupported: boolean
  loadingOperation: 'catalog' | 'track' | 'import'
  pendingId: string | null
  cancelLoading: () => void
  error: string | null
  selectTrack: (id: string) => Promise<void>
  importTrack: (
    file?: File,
  ) => Promise<{ imported: true; name: string } | { imported: false; message: string } | undefined>
  setTimeOffset: (offset: number) => Promise<void>
  /** 截图用：同步取此刻显示的字幕；参数为视频原始分辨率 */
  captureSubtitle: (videoWidth: number, videoHeight: number) => SubtitleCapture
}

/**
 * 字幕失败时显示的说明。图片字幕（PGS）的会话错误带错误码，按错误码取文案；
 * 其余是解析器的内部细节：简体中文界面照原样显示，其他语言只显示概括说明。
 */
const describeSubtitleError = (cause: unknown, fallback: string) => {
  if (cause instanceof DOMException && cause.name === 'TimeoutError')
    return t('player:subtitle.failed.timeout')
  // 外挂字幕导入失败（SubtitleError）用 reason 作错误码，对应 errors:subtitle.<reason>
  if (cause instanceof SubtitleError)
    return describeError({ code: cause.reason, message: cause.message }, fallback, {
      domain: 'subtitle',
    })
  return describeError(cause, fallback, { domain: 'pgs' })
}

const NativeSubtitleContext = createContext<NativeSubtitleContextValue | null>(null)

interface NativeSubtitleProviderProps extends PropsWithChildren {
  video: HTMLVideoElement | null
  rotation: Rotation
  runtime: PlayerRuntime
  catalog: SubtitleCatalogPort
  source: DurableMediaSource
  hash: string
}

export const NativeSubtitleProvider = ({
  video,
  rotation,
  runtime,
  catalog,
  source,
  hash,
  children,
}: NativeSubtitleProviderProps) => {
  const { subtitleScale } = usePlayerSettingsValue()
  const remoteText = catalog.supportsRemoteText?.(source) ?? false
  const embeddedSupported = embeddedSubtitlesAvailable(source) || remoteText
  const [loadingOperation, setLoadingOperation] = useState<'catalog' | 'track' | 'import'>(
    'catalog',
  )
  const requestRef = useRef<AbortController | null>(null)
  // 用户换轨、取消或导入后，初始化和旧请求不能再覆盖当前意图。
  const intentRef = useRef(0)
  const catalogRequestRef = useRef<AbortController | null>(null)
  const adapterRef = useRef<SubtitleRenderers | null>(null)
  /** 文本与位图字幕各一块画布，尺寸始终一致 */
  const canvasRef = useRef<HTMLCanvasElement[] | null>(null)
  const releaseAdapterRef = useRef<(() => void) | null>(null)
  const [readyAdapter, setReadyAdapter] = useState<SubtitleRenderers | null>(null)
  const [tracks, setTracks] = useState<SubtitleTrackOption[]>([])
  const [selectedId, setSelectedId] = useState('off')
  const [timeOffset, setTimeOffset] = useState(0)
  const [loading, setLoading] = useState(true)
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    readyAdapter?.setFontScale(subtitleScale)
  }, [readyAdapter, subtitleScale])

  const persistSelection = useCallback(
    async (option: SubtitleTrackOption | null, resolved?: ResolvedSubtitleTrack) => {
      const intent = intentRef.current
      const history = await db.history.get(hash)
      if (intent !== intentRef.current) return
      const previous = history?.subtitles ?? { defaultId: -1, timeOffset: 0, tags: [] }
      const tags = [...previous.tags]
      if (option) {
        const tag = {
          id: option.historyId,
          origin: option.origin,
          embedded: option.embedded,
          path: resolved?.kind === 'text' ? resolved.persistencePath : undefined,
          content: resolved?.kind === 'text' ? resolved.persistenceContent : undefined,
          title: option.title,
          language: option.language,
        }
        const index = tags.findIndex((tag) => tag.id === option.historyId)
        if (index >= 0) tags[index] = tag
        else tags.push(tag)
        const bytes = tags.reduce(
          (sum, item) =>
            sum + (item.content ? new TextEncoder().encode(item.content).byteLength : 0),
          0,
        )
        if (bytes > 32 * 1024 * 1024) {
          tag.content = undefined
          setError(t('player:subtitle.savedTooLarge'))
        }
      }
      await db.history.update(hash, {
        subtitles: {
          ...previous,
          defaultId: option?.historyId ?? -1,
          tags,
        },
      })
    },
    [hash],
  )

  const activateTrack = useCallback(
    async (option: SubtitleTrackOption, shouldPersist = true, prepared?: ResolvedSubtitleTrack) => {
      const adapter = adapterRef.current
      if (!adapter) {
        prepared?.release?.()
        return
      }
      requestRef.current?.abort()
      const request = new AbortController()
      requestRef.current = request
      setLoadingOperation('track')
      setPendingId(option.id)
      setLoading(true)
      setError(null)
      let trackResolved = false
      try {
        const resolved = prepared ?? (await catalog.resolve(source, option, request.signal))
        if (request.signal.aborted) {
          resolved.release?.()
          return
        }
        if (resolved.kind === 'bitmap') {
          // 位图字幕：会话已就绪，交给位图渲染器；不经过 libass，也没有字体与文本内容
          trackResolved = true
          if (!adapter.setBitmapTrack(resolved.session, resolved.release)) return
          setError(resolved.warning ?? null)
          setSelectedId(option.id)
          if (shouldPersist) await persistSelection(option, resolved)
          return
        }
        let content: string
        let extra: { fonts: string[]; close: () => void } | undefined
        try {
          const response = await fetch(resolved.url, { signal: request.signal })
          if (!response.ok) throw new Error(`字幕读取失败：${response.status}`)
          content = await response.text()
          request.signal.throwIfAborted()
          // libass 会接受没有台词的空脚本，导入时提前拦截，避免替换掉正在显示的字幕。
          if (prepared && !/^\s*Dialogue:/im.test(content))
            throw new SubtitleError('empty', '字幕文件中没有可显示的字幕')
          extra = await catalog.prepareFonts?.(content, request.signal)
          request.signal.throwIfAborted()
        } catch (cause) {
          extra?.close()
          resolved.release?.()
          throw cause
        }
        trackResolved = true
        const release = () => {
          extra?.close()
          resolved.release?.()
        }
        const fonts = [...(resolved.fonts ?? []), ...(extra?.fonts ?? [])]
        if (resolved.session) {
          resolved.session.onReadStatus = (cause) => {
            if (request.signal.aborted) return
            if (cause) reportSubtitleFailure('resolve', cause)
            setError(cause ? t('player:subtitle.failed.remoteRead') : null)
          }
        }
        if (!adapter.setTrack(resolved.url, release, fonts, content, resolved.session)) return
        setError(resolved.warning ?? null)
        setSelectedId(option.id)
        if (shouldPersist) await persistSelection(option, resolved)
        return true
      } catch (cause) {
        if (request.signal.aborted) return
        if (!trackResolved) reportSubtitleFailure('resolve', cause)
        // 新导入文件尚未交给渲染器就失败时，保留原来正在显示的字幕。
        if (!prepared || trackResolved) {
          adapter.close()
          setSelectedId('off')
        }
        setError(describeSubtitleError(cause, t('player:subtitle.failed.load')))
        return false
      } finally {
        if (!request.signal.aborted && requestRef.current === request) {
          setLoading(false)
          setPendingId(null)
        }
      }
    },
    [catalog, persistSelection, source],
  )

  // 字幕实例属于媒体会话；更换呈现 video 只解绑尺寸观察，不释放轨道、字体或 Worker。
  useEffect(
    () => () => {
      requestRef.current?.abort()
      intentRef.current++
      releaseAdapterRef.current?.()
      releaseAdapterRef.current = null
      adapterRef.current = null
      canvasRef.current = null
    },
    [runtime],
  )

  useEffect(() => {
    if (!video) return
    const root = video.closest('[data-player-root]')
    const surface = root?.querySelector('[data-player-subtitle-surface]')
    if (!surface || !root) return
    if (!adapterRef.current || !canvasRef.current) {
      const textCanvas = createSubtitleCanvas()
      const bitmapCanvas = createSubtitleCanvas()
      const fail = (stage: 'renderer' | 'bitmap') => (cause: unknown) => {
        reportSubtitleFailure(stage, cause)
        setLoading(false)
        setSelectedId('off')
        setError(describeSubtitleError(cause, t('player:subtitle.failed.render')))
      }
      const adapter = new SubtitleRenderers(
        new LibassSubtitleAdapter(textCanvas, runtime.clock, fail('renderer')),
        new PgsSubtitleAdapter(bitmapCanvas, runtime.clock, fail('bitmap'), (report) => {
          // 遥测失败不影响字幕与播放
          try {
            reportBitmapSubtitleSession({ ...report, engine: runtime.presentation?.engine })
          } catch {}
        }),
      )
      const unregister = runtime.registerDisposer('subtitle', () => adapter.dispose())
      adapterRef.current = adapter
      canvasRef.current = [textCanvas, bitmapCanvas]
      releaseAdapterRef.current = () => {
        unregister()
        adapter.dispose()
        textCanvas.remove()
        bitmapCanvas.remove()
      }
      // 首次挂载可能先拿到脱离 DOM 的旧 video，等有效表面创建好实例后再初始化字幕。
      setReadyAdapter(adapter)
    }
    const adapter = adapterRef.current
    const canvases = canvasRef.current
    for (const canvas of canvases) if (canvas.parentElement !== surface) surface.appendChild(canvas)
    const resize = () => {
      const layout = computeSubtitleLayout({
        videoWidth: runtime.presentation?.width || video.videoWidth,
        videoHeight: runtime.presentation?.height || video.videoHeight,
        containerWidth: root.clientWidth,
        containerHeight: root.clientHeight,
        // 切核时新 video 的 data-rotation 尚未写入，按 0° 重设画布会清空字幕。
        rotation,
        pixelRatio: window.devicePixelRatio || 1,
      })
      if (!layout) return
      let resized = false
      for (const canvas of canvases) {
        if (applySubtitleLayout(canvas, layout)) resized = true
      }
      if (resized) adapter.resize()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(root)
    video.addEventListener('loadedmetadata', resize)
    let dimensions = ''
    let frame = 0
    const tick = () => {
      const nextDimensions = `${runtime.presentation?.width}:${runtime.presentation?.height}`
      if (nextDimensions !== dimensions) {
        dimensions = nextDimensions
        resize()
      }
      adapter.sync()
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      video.removeEventListener('loadedmetadata', resize)
      observer.disconnect()
    }
  }, [runtime, video, rotation])

  useEffect(() => {
    let cancelled = false
    const initializeAbort = new AbortController()
    catalogRequestRef.current = initializeAbort
    const initialIntent = intentRef.current
    const initialize = async () => {
      const adapter = readyAdapter
      if (!adapter || adapter !== adapterRef.current) return
      adapter.close()
      let embeddedWarning: string | undefined
      setLoadingOperation('catalog')
      setTracks([])
      setSelectedId('off')
      setLoading(true)
      setError(null)
      try {
        const [catalogTracks, history] = await Promise.all([
          catalog.list(source, initializeAbort.signal, (cause) => {
            if (cancelled || initialIntent !== intentRef.current) return
            reportSubtitleFailure('catalog', cause)
            embeddedWarning = describeSubtitleError(cause, t('player:subtitle.failed.init'))
          }),
          db.history.get(hash),
        ])
        if (cancelled) return
        const historyTags = history?.subtitles?.tags ?? []
        const usedHistoryIds = new Set<number>()
        const options: SubtitleTrackOption[] = catalogTracks.map((track) => {
          const historyId = resolveTrackHistoryId(track, historyTags, usedHistoryIds)
          usedHistoryIds.add(historyId)
          return { ...track, historyId }
        })

        for (const tag of historyTags) {
          if (tag.origin !== 'external' || options.some((option) => option.historyId === tag.id))
            continue
          try {
            setLoadingOperation('track')
            const resolved = await catalog.restoreExternal(
              tag.path,
              tag.title,
              `history:${tag.id}`,
              tag.content,
            )
            if (cancelled) {
              resolved.release?.()
              return
            }
            options.push({ ...resolved, historyId: tag.id, language: tag.language })
          } catch (cause) {
            if (!cancelled)
              setError(describeSubtitleError(cause, t('player:subtitle.failed.reselect')))
          }
        }
        if (cancelled) return

        setTracks((current) => [
          ...options,
          ...current.filter((track) => !options.some((item) => item.id === track.id)),
        ])
        if (initialIntent !== intentRef.current) return
        const offset = history?.subtitles?.timeOffset ?? 0
        adapter.setTimeOffset(offset)
        setTimeOffset(offset)

        const defaultId = history?.subtitles?.defaultId
        if (defaultId === -1) {
          adapter.close()
          setSelectedId('off')
          return
        }
        const previous = historyTags.find((tag) => tag.id === defaultId)
        const sameTrack = options.find(
          (option) =>
            option.historyId === defaultId &&
            (option.origin === 'external' ||
              (previous?.embedded?.uid === option.embedded?.uid &&
                previous?.embedded?.codec === option.embedded?.codec)),
        )
        // 只在选择的这一刻读取界面语言，不订阅它的变化：
        // 播放中切换界面语言不应该让当前影片换字幕轨
        const available = options.filter((option) => option.supported !== false)
        const language = getLanguage()
        const preferred = remoteText
          ? selectRemoteSubtitleTrack(available, sameTrack?.historyId, language)
          : selectPreferredSubtitleTrack(available, sameTrack?.historyId, language)
        if (!preferred) return
        // 扫描失败时允许临时使用外挂，保留已有的内嵌轨道偏好。
        const activated = await activateTrack(preferred, !embeddedWarning)
        // 无索引等情况仍可使用原来的外挂；用户已换轨或关闭时不再接管选择。
        if (
          activated === false &&
          remoteText &&
          preferred.origin === 'embedded' &&
          !cancelled &&
          initialIntent === intentRef.current &&
          !requestRef.current?.signal.aborted
        ) {
          const external = selectPreferredSubtitleTrack(
            available.filter((option) => option.origin === 'external'),
            undefined,
            language,
          )
          if (external) await activateTrack(external, false)
        }
      } catch (cause) {
        if (!cancelled && initialIntent === intentRef.current) {
          adapter.close()
          reportSubtitleFailure('catalog', cause)
          setError(describeSubtitleError(cause, t('player:subtitle.failed.init')))
        }
      } finally {
        if (!cancelled && initialIntent === intentRef.current) {
          setLoading(false)
          const warning = embeddedWarning
          if (warning) setError((current) => current ?? warning)
        }
      }
    }
    void initialize()
    return () => {
      cancelled = true
      initializeAbort.abort()
      requestRef.current?.abort()
    }
  }, [activateTrack, catalog, hash, readyAdapter, remoteText, source])

  const selectTrack = useCallback(
    async (id: string) => {
      const adapter = adapterRef.current
      if (!adapter) return
      intentRef.current++
      if (id === 'off') {
        requestRef.current?.abort()
        setLoading(false)
        setPendingId(null)
        recordPlayerAction('subtitle_disable')
        captureFeatureUsed('subtitle', 'disable')
        adapter.close()
        setSelectedId('off')
        setError(null)
        await persistSelection(null)
        return
      }
      const option = tracks.find((track) => track.id === id)
      if (option) {
        recordPlayerAction('subtitle_select', option.origin)
        captureFeatureUsed('subtitle', 'select', option.origin)
        await activateTrack(option)
      }
    },
    [activateTrack, persistSelection, tracks],
  )

  const cancelLoading = useCallback(() => {
    intentRef.current++
    catalogRequestRef.current?.abort()
    requestRef.current?.abort()
    setLoading(false)
    setPendingId(null)
    setError(null)
  }, [])

  const importTrack = useCallback(
    async (file?: File) => {
      const intent = ++intentRef.current
      setLoadingOperation('import')
      requestRef.current?.abort()
      setPendingId(null)
      setLoading(true)
      setError(null)
      try {
        const imported = await catalog.importExternal(file)
        if (!imported) return
        if (intent !== intentRef.current) {
          imported.release?.()
          return
        }
        captureFeatureUsed('subtitle', 'import', 'external')
        const history = await db.history.get(hash)
        if (intent !== intentRef.current) {
          imported.release?.()
          return
        }
        const historyId =
          tracks.find((item) => item.id === imported.id)?.historyId ??
          allocateExternalHistoryId(
            history?.subtitles?.tags ?? [],
            new Set(tracks.map((item) => item.historyId)),
          )
        const option: SubtitleTrackOption = { ...imported, historyId }
        const loaded = await activateTrack(option, true, imported)
        if (intent !== intentRef.current) return
        if (!loaded) return { imported: false as const, message: t('player:subtitle.failed.load') }
        setTracks((items) =>
          items.some((item) => item.id === option.id) ? items : [...items, option],
        )
        return { imported: true as const, name: imported.title }
      } catch (cause) {
        if (intent !== intentRef.current) return
        reportSubtitleFailure('import', cause)
        const message = describeSubtitleError(cause, t('player:subtitle.failed.import'))
        setError(message)
        return { imported: false as const, message }
      } finally {
        if (intent === intentRef.current) setLoading(false)
      }
    },
    [activateTrack, catalog, hash, tracks],
  )

  const updateTimeOffset = useCallback(
    async (offset: number) => {
      const adapter = adapterRef.current
      if (!adapter) return
      const safeOffset = Math.min(9, Math.max(-9, offset))
      adapter.setTimeOffset(safeOffset)
      setTimeOffset(safeOffset)
      const history = await db.history.get(hash)
      const previous = history?.subtitles ?? { defaultId: -1, tags: [] }
      await db.history.update(hash, { subtitles: { ...previous, timeOffset: safeOffset } })
    },
    [hash],
  )

  const captureSubtitle = useCallback(
    (videoWidth: number, videoHeight: number): SubtitleCapture =>
      adapterRef.current?.capture(videoWidth, videoHeight) ?? { available: false, bitmap: null },
    [],
  )

  const value = useMemo(
    () => ({
      tracks,
      captureSubtitle,
      embeddedSupported,
      loadingOperation,
      selectedId,
      timeOffset,
      loading,
      pendingId,
      cancelLoading,
      error,
      selectTrack,
      importTrack,
      setTimeOffset: updateTimeOffset,
    }),
    [
      captureSubtitle,
      embeddedSupported,
      loadingOperation,
      error,
      importTrack,
      loading,
      pendingId,
      cancelLoading,
      selectTrack,
      selectedId,
      timeOffset,
      tracks,
      updateTimeOffset,
    ],
  )


  return <NativeSubtitleContext value={value}>{children}</NativeSubtitleContext>
}

export const useNativeSubtitles = () => {
  const context = use(NativeSubtitleContext)
  if (!context) throw new Error('useNativeSubtitles 必须在 NativeSubtitleProvider 中使用')
  return context
}
