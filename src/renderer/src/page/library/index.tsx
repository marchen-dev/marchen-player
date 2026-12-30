import type { DB_Library, DB_LibraryEpisode } from '@renderer/database/schemas/library'
import type { Scene } from '@renderer/services/library/scenes'
import type { LibraryCardActions } from './LibraryCardContextMenu'
import type { EpisodeProgress, LibraryEntry, LibrarySource, Section } from './selectors'
import { isRemoteKind } from '@marchen-dev/shared/media'
import { MatchDanmakuDialog } from '@renderer/components/modules/shared/MatchDanmakuDialog'
import { VideoDropZone } from '@renderer/components/modules/shared/VideoDropZone'
import { useToast } from '@renderer/components/ui/toast'
import { db } from '@renderer/database/db'
import { removeLibraryEntry, resetLibraryProgress } from '@renderer/database/lib/library-writer'
import { useConfirmationDialog } from '@renderer/hooks/use-dialog'
import { usePageHeader } from '@renderer/hooks/use-page-header'
import { usePlayAnimeFailedToast } from '@renderer/hooks/use-toast'
import { ipcClient } from '@renderer/lib/client'
import { i18n } from '@renderer/lib/i18n'
import { checkIsVideoType } from '@renderer/lib/utils'
import { RouteName } from '@renderer/router'
import { decodeScene } from '@renderer/services/library/scenes'
import { selectFileBatch } from '@renderer/services/player-loading/file-playlist'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useLiveQuery } from 'dexie-react-hooks'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useMediaSources } from '../media-sources/api'
import { DetailPage } from './DetailPage'
import { EmptyState } from './EmptyState'
import { Hero } from './Hero'
import { LibraryShell } from './LibraryShell'
import { AllTitles, PosterGrid, Rail } from './PosterGrid'
import {
  continueEpisode,
  filterLibrary,
  firstPlayable,
  lastEpisode,
  mergeLibrarySource,
  playbackPosition,
} from './selectors'

interface LibraryInfo {
  available: Set<string>
  thumbnails: Map<string, string>
  sources: Map<number, LibrarySource>
  progress: Map<string, EpisodeProgress>
}

// 每条历史只扫描一次，不在列表缓存中保留整库的截图和弹幕。
async function loadInfo(
  items: DB_Library[],
  providers?: Set<string>,
): Promise<LibraryInfo & { fallback: Map<number, string> }> {
  const fallback = new Map<number, string>()
  const available = new Set<string>()
  const thumbnails = new Map<string, string>()
  const progress = new Map<string, EpisodeProgress>()
  const latest = items
    .filter((item) => item.lastWatchedEpisodeId != null)
    .map((item) => lastEpisode(item)?.fileHash)
    .filter(Boolean)

  const wanted = new Set(latest)
  const active = new Set(items.filter((s) => s.lastWatchedEpisodeId != null).map((s) => s.animeId))
  const sources = new Map<number, LibrarySource>()
  const owner = new Map<string, number>()
  for (const s of items) {
    for (const ep of s.episodes) if (ep.fileHash) owner.set(ep.fileHash, s.animeId)
  }
  if (owner.size === 0) return { available, sources, progress, thumbnails, fallback }
  await db.history
    .where('hash')
    .anyOf([...owner.keys()])
    .each((rec) => {
      if (
        !rec.source ||
        (rec.source.kind === 'provider-item' && providers && !providers.has(rec.source.sourceId))
      )
        return
      available.add(rec.hash)
      if (rec.thumbnail && wanted.has(rec.hash)) thumbnails.set(rec.hash, rec.thumbnail)
      const animeId = owner.get(rec.hash)
      if (rec.duration > 0)
        progress.set(rec.hash, { duration: rec.duration, progress: rec.progress })
      const kind = rec.source?.kind
      if (animeId == null) return
      if (rec.thumbnail && active.has(animeId) && !fallback.has(animeId))
        fallback.set(animeId, rec.thumbnail)
      if (kind === 'electron-file') {
        sources.set(animeId, mergeLibrarySource(sources.get(animeId), 'local'))
      } else if (isRemoteKind(rec.source)) {
        sources.set(animeId, mergeLibrarySource(sources.get(animeId), 'remote'))
      }
    })
  return { available, sources, progress, thumbnails, fallback }
}

// 元数据刷新不改变文件关联，不应反复读取包含弹幕、字幕和截图的历史表。
async function loadPlayback(
  shows: DB_Library[],
  providers?: Set<string>,
): Promise<LibraryInfo & { local: Map<number, Scene> }> {
  const info = await loadInfo(shows, providers)
  const local = new Map<number, Scene>()
  const recent = filterLibrary(shows, '', 'recent', i18n.language)
    .filter((item) => continueEpisode(item, info.progress) && info.fallback.has(item.animeId))
    .slice(0, 8)
  for (let i = 0; i < recent.length && local.size < 4; i += 4) {
    await Promise.all(
      recent.slice(i, i + 4).map(async (item) => {
        const hash = lastEpisode(item)?.fileHash
        const fallback = info.fallback.get(item.animeId)
        const src = hash && info.thumbnails.get(hash)
        const previous = viewCache?.playback.local.get(item.animeId)
        let frame = src ? (previous?.src === src ? previous : await decodeScene(src)) : undefined
        if (!frame && fallback && fallback !== src) frame = await decodeScene(fallback)
        if (frame) local.set(item.animeId, frame)
      }),
    )
  }
  return {
    available: info.available,
    progress: info.progress,
    sources: info.sources,
    thumbnails: info.thumbnails,
    local,
  }
}
type Playback = Awaited<ReturnType<typeof loadPlayback>>
let viewCache: { key: string; playback: Playback } | undefined

function libraryRows(shows: DB_Library[], info: Playback) {
  const byId = new Map<number, LibraryEntry>()
  for (const original of shows) {
    const item = {
      ...original,
      episodes: original.episodes.map((ep) =>
        ep.fileHash && !info.available.has(ep.fileHash) ? { ...ep, fileHash: undefined } : ep,
      ),
    }
    const last = lastEpisode(item)?.fileHash
    const resume = continueEpisode(item, info.progress)
    const next = resume ?? firstPlayable(item)
    byId.set(item.animeId, {
      item,
      next,
      source: info.sources.get(item.animeId),
      continuing: !!resume,
      position: next?.fileHash ? playbackPosition(info.progress.get(next.fileHash)) : undefined,
      thumbnail: resume?.fileHash
        ? info.thumbnails.get(resume.fileHash)
        : last
          ? info.thumbnails.get(last)
          : undefined,
    })
  }
  const rows = (list: DB_Library[]) => list.map((item) => byId.get(item.animeId)!)
  const all = rows(filterLibrary(shows, '', 'added', i18n.language))
  const watching = rows(filterLibrary(shows, '', 'recent', i18n.language)).filter(
    (e) => e.continuing,
  )
  const banner = watching.flatMap((row) => {
    const frame = info.local.get(row.item.animeId)
    return frame ? [{ ...frame, row }] : []
  })
  return { byId, banner, watching, all }
}

export default function Library() {
  const { t } = useTranslation(['library', 'player', 'app'])
  const navigate = useNavigate()
  const service = usePlayerLoadingService()
  const { showFailedToast } = usePlayAnimeFailedToast()
  const { toast } = useToast()
  const confirm = useConfirmationDialog()

  const { data: sources } = useMediaSources()
  // 离开影视库期间可能完成补图，选图前读取最新路径。
  const shows = useLiveQuery(() => db.library.toArray(), [])
  const playbackKey = useMemo(
    () =>
      JSON.stringify(
        shows?.map((s) => [
          s.animeId,
          s.lastWatchedEpisodeId,
          ...s.episodes.flatMap((ep) => (ep.fileHash ? [ep.fileHash] : [])),
        ]),
      ),
    [shows],
  )
  const playback = useLiveQuery(
    () =>
      shows
        ? loadPlayback(shows, sources ? new Set(sources.map((s) => s.id)) : undefined)
        : undefined,
    [playbackKey, sources],
    viewCache?.key === playbackKey ? viewCache?.playback : undefined,
  )
  const entries = useMemo(
    () => (shows && playback ? libraryRows(shows, playback) : undefined),
    [shows, playback],
  )
  useEffect(() => {
    if (shows && playback) viewCache = { key: playbackKey, playback }
  }, [shows, playback, playbackKey])
  const [section, setSection] = useState<Section | null>(null)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const animeId = Number(params.get('anime'))
  const originRef = useRef<HTMLElement | null>(null)
  const closeDetails = useCallback(() => {
    if (location.state?.libraryOrigin) navigate(-1)
    else setParams({}, { replace: true })
  }, [location.state, navigate, setParams])
  useEffect(() => {
    if (!animeId && originRef.current) {
      originRef.current.focus({ preventScroll: true })
      originRef.current = null
    }
  }, [animeId])

  const detailEntry = entries?.byId.get(animeId)
  const selectedAnime = detailEntry?.item
  const showDetails = useCallback(
    (item: DB_Library, anchor: HTMLElement | null = null) => {
      originRef.current =
        anchor ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null)
      setParams({ anime: String(item.animeId) }, { state: { libraryOrigin: true } })
    },
    [setParams],
  )
  const onDetails = useCallback(
    (entry: LibraryEntry, anchor: HTMLElement, source: 'hero' | 'watching' | 'all') => {
      captureFeatureUsed('library', 'open_details', source)
      showDetails(entry.item, anchor)
    },
    [showDetails],
  )
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        event.isComposing ||
        document.querySelector('[role="dialog"], [role="menu"]')
      )
        return
      if (detailEntry) closeDetails()
      else if (section && !(event.target instanceof HTMLInputElement && event.target.value))
        setSection(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [section, detailEntry, closeDetails])
  const heroReportedRef = useRef(false)
  const reportHero = useCallback((source: 'tmdb' | 'local' | 'none') => {
    if (heroReportedRef.current) return
    heroReportedRef.current = true
    captureFeatureUsed('library', 'hero_artwork', source)
  }, [])
  const playEpisode = useCallback(
    (
      episode: DB_LibraryEpisode,
      source: 'hero' | 'watching' | 'detail' | 'episode' | 'context_menu',
    ) => {
      if (!episode.fileHash) return
      captureFeatureUsed('library', 'play_episode', source)
      navigate(RouteName.PLAYER, { state: { hash: episode.fileHash } })
    },
    [navigate],
  )

  const onPlay = useCallback(
    (entry: LibraryEntry) => {
      if (entry.next) playEpisode(entry.next, 'watching')
    },
    [playEpisode],
  )

  const importDroppedVideo = useCallback(
    (file: File) => {
      if (!checkIsVideoType(file.name)) {
        showFailedToast({
          title: t('player:home.invalidFormatTitle'),
          description: t('player:home.invalidFormatDescription'),
        })
        return
      }
      navigate(RouteName.PLAYER)
      captureFeatureUsed('library', 'drop_video')
      service.loadFromFile(file)
    },
    [navigate, service, showFailedToast, t],
  )

  // 卡片右键菜单动作。整体 memo 保持引用稳定，避免 memo 化的卡片无谓重渲染
  const cardActions = useMemo<LibraryCardActions>(
    () => ({
      onPlay: (item) => {
        captureFeatureUsed('library', 'context_play')
        const next = entries?.byId.get(item.animeId)?.next
        if (next) playEpisode(next, 'context_menu')
      },
      onDetails: (item) => {
        captureFeatureUsed('library', 'context_details')
        showDetails(item)
      },
      onResetProgress: (item) => {
        captureFeatureUsed('library', 'context_reset_progress')
        void resetLibraryProgress(item.animeId)
      },
      onRevealInFolder: (item) => {
        captureFeatureUsed('library', 'context_reveal_in_folder')
        void revealInFolder(item).then((ok) => {
          if (ok) return
          toast({
            title: t('player:history.revealFailedTitle'),
            description: t('player:history.revealFailedDescription'),
            variant: 'destructive',
          })
        })
      },
      onRemove: (item) => {
        void confirm({
          title: t('removeConfirm', { title: item.title }),
          handleConfirm: () => {
            captureFeatureUsed('library', 'context_remove')
            void removeLibraryEntry(item.animeId)
          },
        })
      },
    }),
    [confirm, playEpisode, t, toast, entries, showDetails],
  )

  const headerState = useMemo(() => ({ title: t('app:routes.library'), actions: null }), [t])
  usePageHeader(headerState)

  const content = !entries ? null : !entries.all.length ? (
    <EmptyState />
  ) : (
    <div className="relative size-full">
      <div className="size-full" inert={!!detailEntry}>
        <main className="library-main" hidden={!!section}>
          {entries.watching.length > 0 && (
            <Hero
              key={entries.watching
                .slice(0, 8)
                .map((row) => row.item.animeId)
                .join(',')}
              enabled={!section && !detailEntry}
              localScenes={entries.banner}
              watching={entries.watching}
              onInitialArtwork={reportHero}
              onPlay={(row) => {
                if (row.next) playEpisode(row.next, 'hero')
              }}
              onDetails={(row, anchor) => onDetails(row, anchor, 'hero')}
            >
              <Rail
                section="watching"
                entries={entries.watching.slice(0, 12)}
                onPlay={onPlay}
                onDetails={onDetails}
                actions={cardActions}
                onAll={() => {
                  captureFeatureUsed('library', 'watching_view_all')
                  setSection('watching')
                }}
              />
            </Hero>
          )}
          <AllTitles
            entries={entries.all}
            actions={cardActions}
            onPlay={onPlay}
            onDetails={onDetails}
          />
        </main>
        {section && (
          <PosterGrid
            section={section}
            entries={entries[section]}
            actions={cardActions}
            onPlay={onPlay}
            onDetails={onDetails}
            onBack={() => setSection(null)}
          />
        )}
      </div>
      {detailEntry && (
        <DetailPage
          key={detailEntry.item.animeId}
          entry={detailEntry}
          onBack={closeDetails}
          section={section}
          onPlay={playEpisode}
        />
      )}
    </div>
  )
  return (
    <VideoDropZone
      active={selectedAnime == null}
      onFileDrop={(_file, files) => {
        const first = selectFileBatch(files)[0]
        if (first) importDroppedVideo(first)
      }}
      className="size-full"
    >
      <LibraryShell>
        {content}
        <MatchDanmakuDialog />
      </LibraryShell>
    </VideoDropZone>
  )
}

/**
 * 在系统文件管理器中定位作品的视频文件：优先 lastWatched 集，否则按集号取首个已导入集。
 * 只有 Electron 本地文件（history.source.kind === 'electron-file'）才有可定位的路径。
 * 返回 false 表示找不到可用路径或主进程定位失败，由调用方提示用户。
 */
async function revealInFolder(item: DB_Library): Promise<boolean> {
  const imported = [...item.episodes]
    .filter((ep) => !!ep.fileHash)
    .sort((a, b) => a.episodeNumber - b.episodeNumber)
  const last = imported.find((ep) => ep.episodeId === item.lastWatchedEpisodeId)
  const candidates = last ? [last, ...imported.filter((ep) => ep !== last)] : imported

  const records = await db.history.bulkGet(candidates.map((ep) => ep.fileHash!))
  const source = records.find((r) => r?.source?.kind === 'electron-file')?.source
  if (source?.kind !== 'electron-file') return false

  try {
    await ipcClient?.app.showItemInFolder({ path: source.path })
    return true
  } catch (error) {
    // 文件被移动属于可预期的外部状态变化，按已恢复（提示用户）上报
    reportOperationalError('ipc', 'library.show_item_in_folder', error, true)
    return false
  }
}
