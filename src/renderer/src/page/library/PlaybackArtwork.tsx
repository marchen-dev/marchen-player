import type { EpisodeProgress } from './selectors'
import { useTranslation } from 'react-i18next'
import { ArtworkImage } from './ArtworkImage'

interface Props {
  sources: (string | undefined)[]
  position?: EpisodeProgress
  playable: boolean
  watched?: boolean
  onExhausted?: () => void
}

export function PlaybackArtwork({ sources, position, playable, watched, onExhausted }: Props) {
  const { t } = useTranslation('library')
  const badge = !playable
    ? t('episode.missing')
    : watched && !position
      ? t('episode.watched')
      : null
  return (
    <span className="library-art library-playback-art">
      <i className="icon-[mingcute--movie-line]" aria-hidden="true" />
      <ArtworkImage sources={sources} onExhausted={onExhausted} />
      {playable && (
        <span className="library-card-play" aria-hidden="true">
          <i className="icon-[mingcute--play-fill]" />
        </span>
      )}
      {badge && <span className="library-time-badge">{badge}</span>}
      {position && <PlaybackTrack position={position} />}
    </span>
  )
}

export function PlaybackTrack({ position }: { position: EpisodeProgress }) {
  return (
    <span className="library-track">
      <span style={{ width: `${(position.progress / position.duration) * 100}%` }} />
    </span>
  )
}
