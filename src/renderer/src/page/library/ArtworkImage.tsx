import { useState } from 'react'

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
    <img
      key={src}
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => {
        if (!sources.some((url) => url && url !== src && !failed.includes(url))) onExhausted?.()
        setFailed((prev) => [...prev, src])
      }}
    />
  )
}
