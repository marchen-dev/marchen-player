import type { Scene } from '@renderer/services/library/scenes'
import type { ReactNode } from 'react'
import type { LibraryEntry } from './selectors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { artworkSrc } from '@renderer/services/library/artwork'
import { requestArtwork } from '@renderer/services/library/artwork-sync'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { sceneStyle, useFixedBackdrops, useLocalBackdrop } from './artwork'
import { HeroSkeleton } from './LibrarySkeleton'
import { PlaybackButton } from './PlaybackButton'
import { episodeName, summaryLine } from './selectors'

interface HeroProps {
  children: ReactNode
  enabled: boolean
  onInitialArtwork: (source: 'tmdb' | 'local' | 'none') => void
  watching: LibraryEntry[]
  onPlay: (entry: LibraryEntry) => void
  onDetails: (entry: LibraryEntry, anchor: HTMLElement) => void
}
export function Hero({
  children,
  enabled,
  onInitialArtwork,
  watching,
  onPlay,
  onDetails,
}: HeroProps) {
  const { t } = useTranslation('library')
  const candidates = watching.slice(0, 8)
  const ids = candidates
    .slice(0, 4)
    .map((row) => row.item.animeId)
    .join(',')
  useEffect(() => {
    if (enabled && ids) for (const id of ids.split(',')) requestArtwork(Number(id))
  }, [ids, enabled])
  const remote = useFixedBackdrops(candidates.map((row) => row.item))
  const scenes: (Scene & { row: LibraryEntry; source: 'tmdb' | 'local' })[] = []
  const [local, pending] = useLocalBackdrop(candidates, remote)
  // 只追加已经按顺序确定的作品，后到的图不能改变当前索引。
  for (const [i, row] of candidates.entries()) {
    if (remote[i] === undefined || (i === pending && !local[i])) break
    const frame = remote[i] ?? local[i]
    if (frame) scenes.push({ ...frame, row, source: remote[i] ? 'tmdb' : 'local' })
    if (scenes.length === 4) break
  }
  const waiting = pending !== -1 || remote.includes(undefined)
  const source = scenes[0]?.source ?? (waiting ? undefined : 'none')
  useEffect(() => {
    if (enabled && source) onInitialArtwork(source)
  }, [enabled, source, onInitialArtwork])
  const [index, setIndex] = useState(0)
  const active = index % Math.max(scenes.length, 1)
  const scene = scenes[active]
  const entry = scene?.row
  const heroRef = useRef<HTMLElement>(null)
  const dragRef = useRef<number | null>(null)
  const count = scenes.length
  const move = useCallback(
    (dir: number) => {
      if (count < 2) return
      captureFeatureUsed('library', 'hero_switch', dir > 0 ? 'next' : 'previous')
      setIndex((i) => (i + dir + count) % count)
    },
    [count],
  )
  useEffect(() => {
    const el = heroRef.current
    if (!el || count < 2) return
    let amount = 0
    let last = 0
    let switched = false
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY) || event.ctrlKey) return
      event.preventDefault()
      if (event.timeStamp - last > 170) {
        amount = 0
        switched = false
      }
      last = event.timeStamp
      amount += event.deltaX
      if (!switched && Math.abs(amount) > 60) {
        move(Math.sign(amount))
        switched = true
      }
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [move, count])
  const withRail = (banner: ReactNode) => (
    <div style={sceneStyle(scene)}>
      {banner}
      {children}
    </div>
  )
  if (!entry || !entry.next) return withRail(waiting ? <HeroSkeleton /> : null)
  const { item, next } = entry
  const title = episodeName(next.title)
  return withRail(
    <section
      className="library-hero"
      ref={heroRef}
      aria-label={t('hero.continueWatching')}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault()
          move(e.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
      onPointerDown={(e) => {
        if (e.button === 0 && !(e.target as HTMLElement).closest('button')) {
          dragRef.current = e.clientX
          e.currentTarget.setPointerCapture(e.pointerId)
        }
      }}
      onPointerUp={(e) => {
        if (dragRef.current != null) {
          const delta = dragRef.current - e.clientX
          if (Math.abs(delta) > 48) move(Math.sign(delta))
          dragRef.current = null
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null
      }}
    >
      {scenes.map((frame, i) => (
        <div
          className="library-scene"
          key={frame.row.item.animeId}
          style={sceneStyle(frame)}
          data-live={i === active}
          aria-hidden="true"
        >
          <img className="library-hero-wash" src={artworkSrc(frame.src)} alt="" draggable={false} />
          <img src={artworkSrc(frame.src)} alt="" draggable={false} />
        </div>
      ))}
      <div key={item.animeId} className="library-copy">
        <div className="library-meta">
          {item.airDate && <span>{item.airDate.slice(0, 4)}</span>}
          <span>
            {item.totalEpisodes > 1
              ? t('episodeCount', { count: item.totalEpisodes })
              : item.typeDescription}
          </span>
        </div>
        <h1 lang={CONTENT_LANG} className={item.title.length > 12 ? 'long' : ''} title={item.title}>
          <button
            className="library-hero-title"
            onClick={(event) => onDetails(entry, event.currentTarget)}
          >
            {item.title}
          </button>
        </h1>
        {item.summary && (
          <p className="library-brief" lang={CONTENT_LANG}>
            {summaryLine(item.summary)}
          </p>
        )}
        {item.totalEpisodes > 1 && (
          <div className="library-episode-title">
            <span>{t('card.episode', { episode: next.episodeNumber })}</span>
            {title && (
              <span className="truncate" lang={CONTENT_LANG} title={title}>
                {title}
              </span>
            )}
          </div>
        )}
        <div className="library-actions">
          <PlaybackButton
            position={entry.position}
            onPlay={() => onPlay(entry)}
            label={
              entry.position
                ? t('cta.continue')
                : t('cta.continueEpisode', { episode: next.episodeNumber })
            }
          />
          <button
            className="library-details-link"
            onClick={(e) => onDetails(entry, e.currentTarget)}
          >
            {t('hero.details')}
            <i aria-hidden="true" className="icon-[mingcute--right-line]" />
          </button>
        </div>
      </div>
      {count > 1 && (
        <>
          <div className="library-dots">
            {scenes.map((img, i) => (
              <button
                key={img.row.item.animeId}
                aria-pressed={active === i}
                aria-label={img.row.item.title}
                onClick={() => {
                  if (i === active) return
                  captureFeatureUsed('library', 'hero_switch', 'dot')
                  setIndex(i)
                }}
              />
            ))}
          </div>
          <button
            className="library-arrow prev"
            aria-label={t('hero.prev')}
            onClick={() => move(-1)}
          >
            <i className="icon-[mingcute--left-line]" />
          </button>
          <button
            className="library-arrow next"
            aria-label={t('hero.next')}
            onClick={() => move(1)}
          >
            <i className="icon-[mingcute--right-line]" />
          </button>
        </>
      )}
    </section>,
  )
}
