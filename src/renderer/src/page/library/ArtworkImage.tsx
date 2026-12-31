import { artworkSrc } from '@renderer/services/library/artwork'
import { useEffect, useState } from 'react'

export function ArtworkImage({
  sources,
  eager,
  onExhausted,
}: {
  /** undefined 表示本地截图尚未读完，空数组表示已确认无图。 */
  sources: (string | undefined)[] | undefined
  eager?: boolean
  onExhausted?: () => void
}) {
  const [failed, setFailed] = useState<string[]>([])
  if (!sources) return <span className="library-shimmer" aria-hidden="true" />
  const src = sources.find((url) => url && !failed.includes(url))
  if (!src) return null
  return (
    <LoadingImage
      key={src}
      eager={eager}
      src={artworkSrc(src)}
      onError={() => {
        if (!sources.some((url) => url && url !== src && !failed.includes(url))) onExhausted?.()
        setFailed((prev) => [...prev, src])
      }}
    />
  )
}

// 骨架立即占位，快速命中时跳过微光动画和淡入。
function LoadingImage({
  src,
  onError,
  eager,
}: {
  src: string
  onError: () => void
  eager?: boolean
}) {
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
      {phase !== 'ready' && <span className="library-shimmer" aria-hidden="true" />}
      <img
        src={src}
        alt=""
        loading={eager ? 'eager' : 'lazy'}
        decoding={eager ? 'sync' : 'async'}
        data-phase={phase}
        onLoad={() => setPhase('ready')}
        onError={onError}
      />
    </>
  )
}
