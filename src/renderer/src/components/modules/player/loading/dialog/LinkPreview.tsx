import type { useLinkPreview } from './use-link-preview'
import { Input } from '@renderer/components/ui/input'
import { describeError } from '@renderer/lib/errors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

export function LinkPreview({ link }: { link: ReturnType<typeof useLinkPreview> }) {
  const { t } = useTranslation(['player', 'danmaku'])
  const { url, change, preview, chosen, choose, error } = link
  const part = preview?.kind === 'parts'
  const selected = preview?.episodes.find((e) => e.url === chosen)
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = listRef.current
    const row = list?.querySelector(':checked')?.parentElement
    if (list && row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2
  }, [preview])
  return (
    <>
      <label className="space-y-2 text-sm font-medium">
        <span className="block">{t('matchDialog.paste')}</span>
        <Input
          value={url}
          placeholder="https://www.bilibili.com/video/BV1qoJd6gESh"
          onChange={(e) => change(e.target.value)}
        />
      </label>
      {error ? (
        <p className="text-destructive text-sm" role="alert">
          {describeError(error, t('danmaku:link.status.failed'))}
        </p>
      ) : !preview ? (
        <p role="status" className="text-muted-foreground text-sm">
          {url.trim() ? t('danmaku:link.status.identifying') : t('matchDialog.hint')}
        </p>
      ) : (
        <>
          <div className="flex items-center gap-3 text-sm">
            <strong className="truncate" title={preview.title} lang={CONTENT_LANG}>
              {preview.title}
            </strong>
            {part && (
              <span className="text-muted-foreground ml-auto shrink-0">
                {t('matchDialog.partCount', { count: preview.episodes.length })}{' '}
                {selected?.page && t('matchDialog.selectedPart', { page: selected.page })}
              </span>
            )}
          </div>
          {part && !selected && (
            <p role="alert" className="text-destructive text-sm">
              {t('matchDialog.missingPart', { page: preview.requestedPage ?? 1 })}
            </p>
          )}
          {preview.kind !== 'single' && (
            <div
              ref={listRef}
              role="radiogroup"
              aria-label={part ? t('matchDialog.parts') : t('matchDialog.episodes')}
              className="match-dialog-list relative min-h-0 overflow-y-auto overscroll-contain border-t"
            >
              {preview.episodes.map((item) => (
                <label
                  key={item.url}
                  className="hover:bg-muted has-checked:bg-accent flex min-h-11 items-center gap-3 border-b px-3 py-2 text-sm"
                >
                  <input
                    type="radio"
                    name="link-episode"
                    className="size-4 shrink-0 dark:scheme-dark"
                    checked={item.url === chosen}
                    onChange={() => choose(item)}
                  />
                  {item.page && <span className="text-muted-foreground min-w-9">P{item.page}</span>}
                  <span lang={CONTENT_LANG} className="break-all">
                    {item.title}
                  </span>
                </label>
              ))}
            </div>
          )}
        </>
      )}
    </>
  )
}
