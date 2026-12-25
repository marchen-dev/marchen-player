import type { DB_LibraryEpisode } from '@renderer/database/schemas/library'
import type { EpisodeInfo } from './DetailPage'
import type { LibraryEntry } from './selectors'
import { formatTime } from '@marchen/player-ui/lib/format-time'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { imageUrl } from '@renderer/services/library/artwork'
import { isCompleted } from '@renderer/services/player-runtime/history/playback-history-adapter'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useAtom } from 'jotai'
import { atomWithStorage } from 'jotai/utils'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PlaybackArtwork, PlaybackTrack } from './PlaybackArtwork'
import { episodeName, preferGallery, resumePosition } from './selectors'

const PAGE_SIZE = 100
const onlyPlayableAtom = atomWithStorage('library.onlyPlayable', true, undefined, {
  getOnInit: true,
})

interface Props {
  entry: LibraryEntry
  info: Map<string, EpisodeInfo>
  onPlay: (ep: DB_LibraryEpisode) => void
}
export function EpisodeGrid({ entry, info, onPlay }: Props) {
  const { t } = useTranslation('library')
  const { item, next } = entry
  const [reverse, setReverse] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const watched = new Set(item.watchedEpisodeIds)
  const sorted = useMemo(
    () => [...item.episodes].sort((a, b) => a.episodeNumber - b.episodeNumber),
    [item.episodes],
  )
  const count = sorted.length
  const [failed, setFailed] = useState<Set<number>>(() => new Set())
  const [onlyPlayable, setOnlyPlayable] = useAtom(onlyPlayableAtom)
  const playable = sorted.filter((ep) => ep.fileHash)
  const showFilter = playable.length > 0 && playable.length < count
  const filteringPlayable = showFilter && onlyPlayable
  const visible = filteringPlayable ? playable : sorted
  // 固定分段边界，倒序只改变段和段内剧集的展示顺序。
  const pages = Math.ceil(visible.length / PAGE_SIZE)
  const currentPage = Math.floor(
    visible.findIndex((ep) => ep.episodeId === next?.episodeId) / PAGE_SIZE,
  )
  const [page, setPage] = useState<number>()
  const activePage = Math.min(page ?? Math.max(0, currentPage), pages - 1)
  const start = activePage * PAGE_SIZE
  const episodes = visible.slice(start, start + PAGE_SIZE)
  if (reverse) episodes.reverse()
  const gallery = preferGallery(
    episodes.length,
    episodes.filter(
      (ep) =>
        !failed.has(ep.episodeId) &&
        (imageUrl(ep.stillPath, 'w300') || (ep.fileHash && info.get(ep.fileHash)?.thumbnail)),
    ).length,
    filteringPlayable,
  )
  const [open, setOpen] = useState(false)
  const locateRef = useRef(false)
  const ranges = Array.from({ length: pages }, (_, i) => {
    const index = reverse ? pages - 1 - i : i
    const first = visible[index * PAGE_SIZE].episodeNumber
    const last = visible[Math.min((index + 1) * PAGE_SIZE, visible.length) - 1].episodeNumber
    return {
      index,
      label:
        first === last
          ? String(first)
          : t('detail.interval', { first: String(first), last: String(last) }),
    }
  })
  return (
    <>
      <div className="library-episode-bar">
        <h3>{t('detail.episodesTitle')}</h3>
        <small>{t('episodeCount', { count })}</small>
        <div className="ml-auto" />
        {pages > 1 && (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger className="library-range" title={t('detail.range')}>
              {ranges.find((range) => range.index === activePage)?.label}
              <i className="icon-[mingcute--down-line]" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent
              className="library-range-panel"
              align="end"
              sideOffset={8}
              collisionPadding={12}
              aria-label={t('detail.range')}
              onOpenAutoFocus={(event) => {
                const selected = (event.currentTarget as HTMLElement).querySelector<HTMLElement>(
                  '[aria-pressed=true]',
                )
                if (!selected) return
                event.preventDefault()
                selected.focus({ preventScroll: true })
                selected.scrollIntoView({ block: 'nearest' })
              }}
              onCloseAutoFocus={(event) => {
                if (!locateRef.current) return
                locateRef.current = false
                const target =
                  containerRef.current?.querySelector<HTMLElement>('[aria-current=true]')
                if (!target) return
                event.preventDefault()
                target.focus({ preventScroll: true })
                target.scrollIntoView({ block: 'center' })
              }}
            >
              <strong>{t('detail.range')}</strong>
              <div className="library-range-options">
                {ranges.map(({ index, label }) => (
                  <button
                    key={index}
                    aria-pressed={activePage === index}
                    onClick={() => {
                      if (index !== activePage) captureFeatureUsed('library', 'episode_range')
                      setPage(index)
                      setOpen(false)
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {next && currentPage >= 0 && (
                <button
                  className="library-locate"
                  onClick={() => {
                    captureFeatureUsed('library', 'episode_locate')
                    locateRef.current = true
                    setPage(currentPage)
                    setOpen(false)
                  }}
                >
                  <i className="icon-[mingcute--aiming-line]" aria-hidden="true" />
                  {t('detail.locate', { episode: next.episodeNumber })}
                </button>
              )}
            </PopoverContent>
          </Popover>
        )}
        {showFilter && (
          <div className="library-episode-filter" role="group" aria-label={t('detail.filter')}>
            {[true, false].map((playableOnly) => (
              <button
                key={String(playableOnly)}
                aria-pressed={onlyPlayable === playableOnly}
                onClick={() => {
                  if (onlyPlayable === playableOnly) return
                  captureFeatureUsed('library', 'episode_filter', playableOnly ? 'playable' : 'all')
                  setOnlyPlayable(playableOnly)
                  setPage(undefined)
                }}
              >
                {playableOnly
                  ? t('detail.available', { total: String(playable.length) })
                  : t('detail.all')}
              </button>
            ))}
          </div>
        )}
        <button
          className="library-sort"
          onClick={() => {
            setReverse(!reverse)
            setPage(reverse ? 0 : pages - 1)
          }}
        >
          <i
            className={
              reverse
                ? 'icon-[mingcute--sort-descending-line]'
                : 'icon-[mingcute--sort-ascending-line]'
            }
          />
          {reverse ? t('detail.desc') : t('detail.asc')}
        </button>
      </div>
      <div ref={containerRef} className="library-episodes" data-view={gallery ? 'gallery' : 'grid'}>
        {episodes.map((ep) => {
          const rec = ep.fileHash ? info.get(ep.fileHash) : undefined
          const done = watched.has(ep.episodeId) || (rec && isCompleted(rec.progress, rec.duration))
          const current = ep.episodeId === next?.episodeId
          const position = resumePosition(rec)
          const title = episodeName(ep.title)
          const label = t('episode.label', {
            episode: ep.episodeNumber,
            title,
            status: !ep.fileHash
              ? t('episode.unavailable')
              : position
                ? t('hero.elapsed', { time: formatTime(position.progress) })
                : done
                  ? t('episode.watched')
                  : t('episode.notStarted'),
          })
          return (
            <button
              className="library-ep"
              key={ep.episodeId}
              title={gallery ? undefined : label}
              aria-label={label}
              disabled={!ep.fileHash}
              data-done={!!done}
              aria-current={current}
              onClick={() => onPlay(ep)}
            >
              {gallery ? (
                <>
                  <PlaybackArtwork
                    sources={[imageUrl(ep.stillPath, 'w300'), rec?.thumbnail]}
                    playable={!!ep.fileHash}
                    watched={done}
                    position={position}
                    onExhausted={() => setFailed((old) => new Set(old).add(ep.episodeId))}
                  />
                  <strong className="library-ep-number">
                    {t('card.episode', { episode: ep.episodeNumber })}
                  </strong>
                  {title && (
                    <span lang={CONTENT_LANG} className="library-ep-caption truncate">
                      {title}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {current && <i className="icon-[mingcute--play-fill]" />}
                  {ep.episodeNumber}
                  {position && <PlaybackTrack position={position} />}
                </>
              )}
            </button>
          )
        })}
      </div>
    </>
  )
}
