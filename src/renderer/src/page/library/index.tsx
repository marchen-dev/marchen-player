import type { DB_Library, DB_LibraryEpisode } from '@renderer/database/schemas/library'
import type { LibraryCardActions } from './LibraryCardContextMenu'
import type { LibraryEntry, Section } from './selectors'
import { MatchDanmakuDialog } from '@renderer/components/modules/shared/MatchDanmakuDialog'
import { VideoDropZone } from '@renderer/components/modules/shared/VideoDropZone'
import { useToast } from '@renderer/components/ui/toast'
import { db } from '@renderer/database/db'
import { removeLibraryEntry, resetLibraryProgress } from '@renderer/database/lib/library-writer'
import {
  useBrowseScroll,
  useBrowseState,
  useOpenPlayer,
} from '@renderer/features/player/navigation/playback'
import { useConfirmationDialog } from '@renderer/hooks/use-dialog'
import { usePageHeader } from '@renderer/hooks/use-page-header'
import { usePlayAnimeFailedToast } from '@renderer/hooks/use-toast'
import { ipcClient } from '@renderer/lib/client'
import { i18n } from '@renderer/lib/i18n'
import { checkIsVideoType } from '@renderer/lib/utils'
import { railLimit, thumbnailRevisionAtom } from '@renderer/services/library/preview-cache'
import { selectFileBatch } from '@renderer/services/player-loading/file-playlist'
import { usePlayerLoadingService } from '@renderer/services/player-loading/hooks'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useAtomValue } from 'jotai'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { useMediaSources } from '../media-sources/api'
import { DetailPage } from './DetailPage'
import { EmptyState } from './EmptyState'
import { Hero } from './Hero'
import { LibraryShell } from './LibraryShell'
import { LibrarySkeleton } from './LibrarySkeleton'
import { AllTitles, PosterGrid, Rail } from './PosterGrid'
import { useLibraryOverview } from './preview'
import { libraryRows } from './selectors'

export default function Library() {
  const { t } = useTranslation(['library', 'player', 'app'])
  const navigate = useNavigate()
  const openPlayer = useOpenPlayer()
  const service = usePlayerLoadingService()
  const { showFailedToast } = usePlayAnimeFailedToast()
  const { toast } = useToast()
  const confirm = useConfirmationDialog()

  const thumbnailRevision = useAtomValue(thumbnailRevisionAtom)
  const { data: sources } = useMediaSources()
  const { shows, playback } = useLibraryOverview() ?? {}
  const entries = useMemo(
    () =>
      shows && playback
        ? libraryRows(shows, playback, i18n.language, sources && new Set(sources.map((s) => s.id)))
        : undefined,
    [shows, playback, sources],
  )
  const [section, setSection] = useBrowseState<Section | null>('library.section', null)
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
  }, [section, detailEntry, closeDetails, setSection])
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
      openPlayer({ hash: episode.fileHash })
    },
    [openPlayer],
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
      if (!openPlayer()) return
      captureFeatureUsed('library', 'drop_video')
      service.loadFromFile(file)
    },
    [openPlayer, service, showFailedToast, t],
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

  const listRef = useRef<HTMLElement>(null)
  useBrowseScroll('library.main', listRef, !!entries?.all.length && !section)
  const content = !entries ? (
    <LibrarySkeleton />
  ) : !entries.all.length ? (
    <EmptyState />
  ) : (
    <div className="relative size-full">
      <div className="size-full" inert={!!detailEntry}>
        <main ref={listRef} className="library-main" hidden={!!section}>
          {entries.watching.length > 0 && (
            <Hero
              key={[
                thumbnailRevision,
                ...entries.watching.slice(0, 8).map((row) => row.item.animeId),
              ].join(',')}
              enabled={!section && !detailEntry}
              watching={entries.watching}
              onInitialArtwork={reportHero}
              onPlay={(row) => {
                if (row.next) playEpisode(row.next, 'hero')
              }}
              onDetails={(row, anchor) => onDetails(row, anchor, 'hero')}
            >
              <Rail
                section="watching"
                entries={entries.watching.slice(0, railLimit)}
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
