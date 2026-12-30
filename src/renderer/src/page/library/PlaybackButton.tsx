import type { EpisodeProgress } from './selectors'
import { formatTime } from '@marchen-dev/player-ui/lib/format-time'
import { useTranslation } from 'react-i18next'

interface Props {
  label: string
  position?: EpisodeProgress
  disabled?: boolean
  onPlay: () => void
}

export function PlaybackButton({ label, position, disabled, onPlay }: Props) {
  const { t } = useTranslation('library')
  const elapsed = position ? formatTime(position.progress).padStart(5, '0') : undefined
  return (
    <button
      className="library-play"
      disabled={disabled}
      onClick={onPlay}
      title={
        position
          ? t('hero.remaining', { count: Math.ceil((position.duration - position.progress) / 60) })
          : undefined
      }
    >
      {position && (
        <span
          className="library-play-fill"
          aria-hidden="true"
          style={{ width: `${(position.progress / position.duration) * 100}%` }}
        />
      )}
      {!disabled && <i className="icon-[mingcute--play-fill]" aria-hidden="true" />}
      <span>{label}</span>
      {elapsed && (
        <span className="library-play-time">
          <span aria-hidden="true">{elapsed}</span>
          <span className="sr-only">{t('hero.elapsed', { time: elapsed })}</span>
        </span>
      )}
    </button>
  )
}
