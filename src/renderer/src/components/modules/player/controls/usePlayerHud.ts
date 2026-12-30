import { useCallback, useEffect, useState } from 'react'

export type VolumeFeedback = { kind: 'volume'; percent: number } | { kind: 'muted' }

export function usePlayerHud(sourceId: string | undefined) {
  const [notice, setNotice] = useState<{ sourceId: string; value: VolumeFeedback } | null>(null)
  const show = useCallback(
    (next: VolumeFeedback) => {
      if (!sourceId) return
      setNotice({ sourceId, value: next })
    },
    [sourceId],
  )
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(setNotice, 1000, null)
    return () => window.clearTimeout(timer)
  }, [notice])
  const clear = useCallback(() => setNotice(null), [])
  return { feedback: notice && notice.sourceId === sourceId ? notice.value : null, show, clear }
}
