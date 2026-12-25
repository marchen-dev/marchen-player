import type { LibraryEntry } from './selectors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { imageUrl, posterSources } from '@renderer/services/library/artwork'
import { requestArtwork } from '@renderer/services/library/artwork-sync'
import { memo, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { ArtworkImage } from './ArtworkImage'
import { PlaybackArtwork } from './PlaybackArtwork'
import { episodeName } from './selectors'
export interface CardEvents {
  onPlay: (entry: LibraryEntry) => void
  onDetails: (entry: LibraryEntry, anchor: HTMLElement, source: 'watching' | 'all') => void
}
export const PosterCard = memo(
  ({ entry, wide, onPlay, onDetails }: CardEvents & { entry: LibraryEntry; wide: boolean }) => {
    const { t } = useTranslation('library')
    const { item, position, next, thumbnail } = entry
    const cardRef = useRef<HTMLElement>(null)
    useEffect(() => {
      const card = cardRef.current
      if (!card) return
      let timer: number | undefined
      const observer = new IntersectionObserver(([visible]) => {
        window.clearTimeout(timer)
        if (!visible.isIntersecting) return
        // 快速滚动时跳过一闪而过的海报，避免补图队列积压。
        timer = window.setTimeout(() => {
          observer.disconnect()
          requestArtwork(item.animeId)
        }, 150)
      })
      observer.observe(card)
      return () => {
        window.clearTimeout(timer)
        observer.disconnect()
      }
    }, [item.animeId])
    const direct = wide && !!next
    const sources = wide
      ? [
          thumbnail,
          imageUrl(next?.stillPath, 'w300'),
          imageUrl(item.artwork?.backdropPath, 'w1280'),
          ...posterSources(item),
        ]
      : posterSources(item)
    const episodeTitle = next && episodeName(next.title)
    const type =
      item.totalEpisodes > 1
        ? t('episodeCount', { count: item.totalEpisodes })
        : item.typeDescription
    const label =
      wide && next && item.totalEpisodes > 1
        ? episodeTitle
          ? t('card.episodeTitle', { episode: next.episodeNumber, title: episodeTitle })
          : t(position ? 'card.episode' : 'card.next', { episode: next.episodeNumber })
        : item.airDate
          ? t('card.meta', { year: item.airDate.slice(0, 4), type })
          : type
    return (
      <article
        ref={cardRef}
        className="library-card"
        data-anime={item.animeId}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          event.currentTarget.dispatchEvent(
            new MouseEvent('contextmenu', {
              bubbles: true,
              cancelable: true,
              clientX: rect.left + 12,
              clientY: rect.top + 12,
            }),
          )
        }}
      >
        <button
          className="library-poster"
          aria-label={t(direct ? 'card.quick' : 'card.info', { title: item.title })}
          onClick={(e) =>
            direct ? onPlay(entry) : onDetails(entry, e.currentTarget, wide ? 'watching' : 'all')
          }
        >
          {direct ? (
            <PlaybackArtwork sources={sources} playable position={position} />
          ) : (
            <span className="library-art">
              <i className="icon-[mingcute--movie-line]" />
              <ArtworkImage sources={sources} />
            </span>
          )}
        </button>
        <button
          className="library-name"
          onClick={(e) => onDetails(entry, e.currentTarget, wide ? 'watching' : 'all')}
        >
          <strong title={item.title} lang={CONTENT_LANG}>
            {item.title}
          </strong>
        </button>
        <small lang={wide && episodeTitle ? CONTENT_LANG : undefined} title={label}>
          {label}
        </small>
      </article>
    )
  },
)
PosterCard.displayName = 'PosterCard'
