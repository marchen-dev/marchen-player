import { artworkSrc } from '@renderer/services/library/artwork'
import { useEffect, useState } from 'react'

export function ArtworkImage({
  sources,
  onExhausted,
}: {
  sources: (string | undefined)[]
  onExhausted?: () => void
}) {
  const [failed, setFailed] = useState<string[]>([])
  const src = sources.find((url) => url && !failed.includes(url))
  if (!src) return null
  return (
    <LoadingImage
      key={src}
      src={artworkSrc(src)}
      onError={() => {
        if (!sources.some((url) => url && url !== src && !failed.includes(url))) onExhausted?.()
        setFailed((prev) => [...prev, src])
      }}
    />
  )
}

// 每个候选地址独立计时，快速命中时跳过微光和淡入。
function LoadingImage({ src, onError }: { src: string; onError: () => void }) {
  const [phase, setPhase] = useState<'pending' | 'loading' | 'ready'>('pending')
  useEffect(() => {
    if (phase !== 'pending') return
    const timer = window.setTimeout(
      () => setPhase((current) => (current === 'pending' ? 'loading' : current)),
      150,
    )
    return () => window.clearTimeout(timer)
  }, [phase])
  return (
    <>
      {phase === 'loading' && <span className="library-shimmer" aria-hidden="true" />}
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        data-phase={phase}
        onLoad={() => setPhase('ready')}
        onError={onError}
      />
    </>
  )
}
