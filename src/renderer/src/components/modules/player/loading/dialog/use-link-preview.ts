import type { LinkSelection } from '@marchen-dev/shared/danmaku'
import { errorFromFailure } from '@marchen-dev/shared/errors'
import { ipcClient } from '@renderer/lib/client'
import { t } from '@renderer/lib/i18n'
import { reportLinkFailure } from '@renderer/services/danmaku'
import { useEffect, useState } from 'react'

export function useLinkPreview(active: boolean) {
  const [url, setUrl] = useState('')
  const [preview, setPreview] = useState<LinkSelection>()
  const [chosen, setChosen] = useState<string>()
  const [error, setError] = useState<unknown>()
  const input = url.trim()
  useEffect(() => {
    const ipc = ipcClient?.danmaku
    if (!ipc || !active || !input || preview || error) return
    const requestId = crypto.randomUUID()
    let stale = false
    let pending = false
    const timer = setTimeout(async () => {
      pending = true
      try {
        const response = await ipc.importLink({ url: input, requestId, previewOnly: true })
        if (stale) return
        if (!response.ok) throw errorFromFailure(response, t('danmaku:link.status.failed'))
        const data = response.selection
        if (!data) throw new Error('未返回链接信息')
        setPreview(data)
        setChosen(
          data.kind === 'single'
            ? data.episodes[0]?.url
            : data.kind === 'parts'
              ? data.episodes.find((e) => e.page === data.requestedPage)?.url
              : undefined,
        )
      } catch (reason) {
        if (stale) return
        setError(reason)
        reportLinkFailure('danmaku_link_preview', reason)
      } finally {
        pending = false
      }
    }, 350)
    return () => {
      stale = true
      clearTimeout(timer)
      if (pending) void ipc.cancelImport({ requestId }).catch(() => {})
    }
  }, [input, active, preview, error])
  function change(value: string) {
    setUrl(value)
    setPreview(undefined)
    setChosen(undefined)
    setError(undefined)
  }
  function choose(item: LinkSelection['episodes'][number]) {
    if (item.page) {
      const next = new URL(input)
      next.searchParams.set('p', String(item.page))
      setUrl(next.href)
    }
    setChosen(item.url)
  }
  return {
    url,
    change,
    preview,
    chosen,
    choose,
    error,
    reload: () => {
      setError(undefined)
    },
  }
}
