import type {
  FullscreenPort,
  PlayerPorts,
  ResolvedTextSubtitleTrack,
  SourceLifecyclePort,
  SubtitleCatalogPort,
  SubtitleTrackDescriptor,
} from './ports'
import { isStreamedKind, SubtitleError } from '@marchen-dev/shared/media'
import { t } from '@renderer/lib/i18n'
import { readImportedText } from '@renderer/services/telemetry/imported-text'
import { parseTextSubtitles, textSubtitlesToAss } from '../../media/subtitles/text'
import { getWebPlaylist } from '../../player-loading/file-playlist'
import { webPlayerCapabilities } from './capabilities'
import { listEmbeddedSubtitles, resolveEmbeddedTrack } from './embedded-catalog'
import { createResourceLifecyclePort } from './resource-lifecycle'
import { videoSnapshotPort } from './video-snapshot'

export const createWebPlayerPorts = (): PlayerPorts => {
  const sourceLifecycle = createWebSourceLifecyclePort()
  return {
    capabilities: webPlayerCapabilities,
    fullscreen: createBrowserFullscreenPort(),
    sourceLifecycle,
    playlist: {
      // 示例视频只有一集：列表里显示它自己并标为正在播放，与普通视频一致
      list: async (source) =>
        source.kind === 'sample'
          ? [{ id: source.hash, name: source.name, sample: source.sampleId }]
          : isStreamedKind(source)
            ? []
            : getWebPlaylist(),
      play: (entry) => {
        if (entry.file)
          void import('../../player-loading').then(({ getPlayerLoadingService }) =>
            getPlayerLoadingService().loadFromFile(entry.file!),
          )
      },
    },
    snapshot: videoSnapshotPort(640),
    subtitles: createWebSubtitleCatalogPort(sourceLifecycle),
  }
}

export const createBrowserFullscreenPort = (): FullscreenPort => ({
  mode: 'dom',
  getSnapshot: () => ({ active: Boolean(document.fullscreenElement), mode: 'dom' }),
  enter: async (root) => {
    if (document.fullscreenElement === root) return
    await root.requestFullscreen()
  },
  exit: async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
  },
  toggle: async (root) => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await root.requestFullscreen()
  },
  subscribe: (listener) => {
    const notify = () => listener({ active: Boolean(document.fullscreenElement), mode: 'dom' })
    document.addEventListener('fullscreenchange', notify)
    return () => document.removeEventListener('fullscreenchange', notify)
  },
})

export const createWebSourceLifecyclePort = createResourceLifecyclePort

export const createWebSubtitleCatalogPort = (
  sourceLifecycle: SourceLifecyclePort,
  selectFile: () => Promise<File | null> = selectSubtitleFile,
): SubtitleCatalogPort => {
  const descriptors = new Map<string, SubtitleTrackDescriptor>()
  const tracks = new Map<string, ResolvedTextSubtitleTrack>()
  const files = new Map<string, File>()
  let mediaHash: string | undefined

  const createResolvedFileTrack = async (id: string, file: File) => {
    const format = file.name.toLowerCase().split('.').pop()
    if (file.size > 8 * 1024 * 1024) throw new SubtitleError('too_large', '外挂字幕超过 8 MiB')
    const buffer = await file.arrayBuffer().catch((cause: unknown) => {
      throw new SubtitleError(
        'read_failed',
        cause instanceof Error ? cause.message : '字幕文件读取失败',
      )
    })
    const content = await readImportedText(new Uint8Array(buffer), 'subtitle')
    const converted =
      format === 'srt' || format === 'vtt' ? parseTextSubtitles(content, format) : undefined
    // 渲染器按 UTF-8 读取 URL，ASS/SSA 也要使用解码后的文本。
    const source = await sourceLifecycle.prepareResource({
      kind: 'blob',
      blob: new Blob([converted ? textSubtitlesToAss(converted.cues) : content], {
        type: 'text/plain;charset=utf-8',
      }),
    })
    const track: ResolvedTextSubtitleTrack = {
      id,
      title: file.name,
      origin: 'external',
      kind: 'text',
      url: source.url,
      persistenceContent: content,
      warning: converted?.warnings.join(t('player:subtitle.warning.separator')) || undefined,
      release: () => {
        source.release()
        tracks.delete(id)
      },
    }
    tracks.set(id, track)
    return track
  }

  return {
    list: async (source, signal, onEmbeddedFailure) => {
      if (mediaHash && mediaHash !== source.hash) {
        for (const track of [...tracks.values()]) track.release?.()
        tracks.clear()
        files.clear()
        descriptors.clear()
      }
      mediaHash = source.hash
      return [...(await listEmbeddedSubtitles(source, signal, onEmbeddedFailure)), ...descriptors.values()]
    },
    importExternal: async (dropped) => {
      const file = dropped ?? (await selectFile())
      if (!file) return null
      const id = createId()
      const descriptor: SubtitleTrackDescriptor = {
        id,
        title: file.name,
        origin: 'external',
      }
      const resolved = await createResolvedFileTrack(id, file)
      descriptors.set(id, descriptor)
      files.set(id, file)
      return resolved
    },
    restoreExternal: async (_path, title, id = createId(), content) => {
      if (content === undefined) throw new Error(`请重新导入外挂字幕：${title}`)
      const file = new File([content], title, { type: 'text/plain' })
      if (file.size > 8 * 1024 * 1024) throw new Error('保存的字幕超过 8 MiB')
      descriptors.set(id, { id, title, origin: 'external' })
      files.set(id, file)
      return createResolvedFileTrack(id, file)
    },
    resolve: async (source, track: SubtitleTrackDescriptor, signal) => {
      if (track.origin === 'embedded') {
        return resolveEmbeddedTrack(source, track, signal)
      }
      const resolved = tracks.get(track.id)
      if (resolved) return resolved
      const file = files.get(track.id)
      if (file) return createResolvedFileTrack(track.id, file)
      throw new Error(`字幕轨道不存在：${track.title}`)
    },
  }
}

const selectSubtitleFile = () =>
  new Promise<File | null>((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.ass,.ssa,.srt,.vtt'
    input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.click()
  })

const createId = () =>
  globalThis.crypto?.randomUUID?.() ?? `player-source-${Date.now()}-${Math.random()}`
