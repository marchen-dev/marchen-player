import type { VolumeFeedback } from './usePlayerHud'
import { GlassFilter } from '@marchen-dev/player-ui'
import { useTranslation } from 'react-i18next'

export function PlayerHud({
  value,
}: {
  value: VolumeFeedback | { kind: 'rate'; rate: number } | null
}) {
  const { t } = useTranslation('player')
  if (!value) return null
  const [icon, label] = (() => {
    switch (value.kind) {
      case 'volume':
        return [
          value.percent ? 'icon-[mingcute--volume-line]' : 'icon-[mingcute--volume-mute-line]',
          `${value.percent}%`,
        ]
      case 'muted':
        return ['icon-[mingcute--volume-mute-line]', t('controls.hudMuted')]
      case 'rate':
        return ['icon-[mingcute--fast-forward-fill]', t('controls.holdSpeed', { rate: value.rate })]
    }
  })()
  return (
    <div
      role="status"
      data-player-hud={value.kind}
      className="pointer-events-none absolute inset-x-0 top-12 flex justify-center"
    >
      <span className="bg-player-hud player-glass relative flex h-9 items-center gap-2 rounded-full border border-white/10 px-4 text-sm font-medium text-white tabular-nums shadow-sm">
        <GlassFilter variant="hud" />
        <i aria-hidden className={`${icon} size-[18px]`} />
        {value.kind === 'volume' ? (
          <>
            <span aria-hidden className="h-1 w-16 overflow-hidden rounded-full bg-white/25">
              <span
                className="block h-full origin-left rounded-full bg-white"
                style={{ transform: `scaleX(${Math.min(1, value.percent / 100)})` }}
              />
            </span>
            <span className="w-10 text-right">{label}</span>
          </>
        ) : (
          label
        )}
      </span>
    </div>
  )
}
