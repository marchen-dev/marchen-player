import type { DB_LibraryEpisode } from '@renderer/database/schemas/library'
import type { LibraryEntry, Section } from './selectors'
import { db } from '@renderer/database/db'
import { CONTENT_LANG, formatNumber } from '@renderer/lib/i18n'
import { artworkSrc, posterSources } from '@renderer/services/library/artwork'
import { requestArtwork } from '@renderer/services/library/artwork-sync'
import { decodeScene } from '@renderer/services/library/scenes'
import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sceneStyle, useFixedBackdrops, usePosterTheme } from './artwork'
import { ArtworkImage } from './ArtworkImage'
import { EpisodeGrid } from './EpisodeGrid'
import { PlaybackButton } from './PlaybackButton'
import { lastEpisode } from './selectors'

export interface EpisodeInfo {
  thumbnail?: string
  progress: number
  duration: number
}
interface Props {
  entry: LibraryEntry
  section: Section | null
  onBack: () => void
  onPlay: (ep: DB_LibraryEpisode, source: 'detail' | 'episode') => void
}
export function DetailPage({ entry, section, onBack, onPlay }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => headingRef.current?.focus({ preventScroll: true }), [])
  const { t } = useTranslation('library')
  const { item, next, position } = entry

  useEffect(() => requestArtwork(item.animeId, 'detail'), [item.animeId])
  const [initialArtwork] = useState(item)
  const [remote] = useFixedBackdrops([initialArtwork])
  const historyKey = JSON.stringify(
    item.episodes.flatMap((ep) => (ep.fileHash ? [ep.fileHash] : [])),
  )
  const detail = useLiveQuery(async () => {
    const preview = entry.thumbnail ? decodeScene(entry.thumbnail) : undefined
    const result = new Map<string, EpisodeInfo>()
    const hashes = item.episodes.flatMap((ep) => (ep.fileHash ? [ep.fileHash] : []))
    if (hashes.length)
      await db.history
        .where('hash')
        .anyOf(hashes)
        .each(({ hash, thumbnail, duration, progress }) => {
          result.set(hash, { thumbnail, duration, progress })
        })
    let scene = await preview
    if (!scene) {
      const hash = lastEpisode(item)?.fileHash
      const frames = new Set<string>()
      const last = hash && result.get(hash)?.thumbnail
      if (last) frames.add(last)
      for (const record of result.values()) {
        if (record.thumbnail) frames.add(record.thumbnail)
        if (frames.size >= 5) break
      }
      for (const src of frames) {
        if (src === entry.thumbnail) continue
        scene = await decodeScene(src)
        if (scene) break
      }
    }
    return { info: result, scene }
  }, [historyKey, item.lastWatchedEpisodeId, entry.thumbnail])
  const info = detail?.info
  const scene = remote === null ? detail?.scene : remote
  const ready = remote !== undefined && !!detail
  const poster = usePosterTheme(initialArtwork, ready && scene?.hue == null)
  const single = item.totalEpisodes === 1 && item.episodes.length === 1
  const duration = single && next?.fileHash ? info?.get(next.fileHash)?.duration : undefined
  const minutes =
    duration && Number.isFinite(duration) && duration > 0
      ? Math.max(1, Math.floor(duration / 60))
      : 0
  const hours = Math.floor(minutes / 60)
  const runtime =
    hours && minutes % 60
      ? t('detail.runtime', { hours: formatNumber(hours), minutes: formatNumber(minutes % 60) })
      : hours
        ? t('detail.hours', { hours: formatNumber(hours) })
        : t('detail.minutes', { minutes: formatNumber(minutes) })
  const [long, setLong] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const summaryRef = useCallback(
    (el: HTMLParagraphElement | null) => {
      if (!el || expanded) return
      const measure = () => setLong(el.scrollHeight > el.clientHeight + 1)
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(el)
      return () => observer.disconnect()
    },
    [expanded],
  )
  const label = !next
    ? t('episode.unavailable')
    : entry.continuing || (position && position.progress < position.duration)
      ? item.totalEpisodes > 1
        ? t('cta.continueEpisode', { episode: next.episodeNumber })
        : t('cta.continue')
      : position && position.progress >= position.duration
        ? t('cta.replay')
        : t('cta.start')
  return (
    <main
      className="library-detail"
      data-single={single}
      aria-busy={!ready}
      style={sceneStyle(scene?.hue != null ? scene : poster)}
    >
      <section className="library-detail-art" data-art={!!scene || !ready}>
        {scene && (
          <div className="library-scene" data-live="true">
            <img src={artworkSrc(scene.src)} alt="" />
          </div>
        )}
        <button className="library-up" onClick={onBack}>
          <i className="icon-[mingcute--left-line]" />
          {section ? t(`shelf.${section}`) : t('detail.back')}
        </button>
        {!scene && ready && (
          <div className="library-detail-poster">
            <ArtworkImage sources={posterSources(initialArtwork)} />
          </div>
        )}
        <div className="library-copy">
          <div className="library-meta">
            {item.airDate && <span>{item.airDate.slice(0, 4)}</span>}
            {item.typeDescription && <span lang={CONTENT_LANG}>{item.typeDescription}</span>}
            {item.totalEpisodes > 1 && (
              <span>{t('episodeCount', { count: item.totalEpisodes })}</span>
            )}
            {minutes > 0 && <span>{runtime}</span>}
            {item.rating > 0 && (
              <span>
                <i className="icon-[mingcute--star-fill]" /> {item.rating.toFixed(1)}
              </span>
            )}
          </div>

          <h1
            ref={headingRef}
            tabIndex={-1}
            lang={CONTENT_LANG}
            className={item.title.length > 12 ? 'long' : ''}
          >
            {item.title}
          </h1>
          {item.summary && (
            <p
              ref={single ? undefined : summaryRef}
              className={single || expanded ? 'expanded' : ''}
              lang={CONTENT_LANG}
            >
              {item.summary}
            </p>
          )}
          {!single && long && (
            <button
              className="library-expand"
              aria-expanded={expanded}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? t('detail.hide') : t('detail.show')}
            </button>
          )}

          <div className="library-actions">
            <PlaybackButton
              label={label}
              position={position && position.progress < position.duration ? position : undefined}
              disabled={!next}
              onPlay={() => next && onPlay(next, 'detail')}
            />
          </div>
        </div>
      </section>
      {item.episodes.length > 1 && info && (
        <EpisodeGrid entry={entry} info={info} onPlay={(ep) => onPlay(ep, 'episode')} />
      )}
    </main>
  )
}
