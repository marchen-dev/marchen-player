import type { useMatchSearch } from './use-match-search'
import { Button } from '@renderer/components/ui/button'
import { Input } from '@renderer/components/ui/input'
import { CONTENT_LANG, formatNumber } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { useTranslation } from 'react-i18next'

export function MatchSearch({ search }: { search: ReturnType<typeof useMatchSearch> }) {
  const { t } = useTranslation(['player', 'common'])
  const { value, query, change, works, work, current, select, result } = search
  const cap = 'flex min-h-10 items-center gap-2 bg-muted/60 px-3 text-sm text-muted-foreground'
  const row =
    'flex min-h-11 w-full items-center gap-3 border-b border-border/60 px-3 py-2 text-left text-sm hover:bg-muted/70'
  return (
    <>
      <Input
        type="search"
        aria-label={t('matchDialog.search')}
        placeholder={t('matchDialog.searchPlaceholder')}
        value={value}
        onChange={(e) => change(e.target.value)}
        className="shrink-0"
      />
      {works.length === 0 ? (
        <div role="status" className="text-muted-foreground text-sm">
          {!query ? (
            t('matchDialog.noCandidates')
          ) : query.length < 2 ? (
            t('matchDialog.short')
          ) : result.pending ? (
            t('matchDialog.searching')
          ) : result.isError ? (
            <>
              {t('matchDialog.searchFailed')}{' '}
              <Button variant="outline" onClick={() => void result.refetch()}>
                {t('common:action.retry')}
              </Button>
            </>
          ) : (
            t('matchDialog.noResults')
          )}
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden rounded-md border min-[456px]:grid-cols-[46%_54%]">
          <div
            className={cn(
              'min-w-0 flex-col min-[456px]:flex min-[456px]:border-r',
              work && current.detail ? 'hidden' : 'flex',
            )}
          >
            <div className={cap}>
              {query ? t('matchDialog.works') : t('matchDialog.candidates')}{' '}
              {formatNumber(works.length)}
            </div>
            <div
              key={query}
              className="match-dialog-list min-h-0 overflow-y-auto overscroll-contain"
            >
              {works.map((w) => (
                <button
                  key={w.animeId}
                  type="button"
                  aria-pressed={w === work}
                  className={cn(row, 'aria-pressed:bg-accent aria-pressed:font-semibold')}
                  onClick={() =>
                    select({
                      work: w.animeId,
                      detail: true,
                      episode: w === work ? current.episode : undefined,
                    })
                  }
                >
                  <span className="break-all" lang={CONTENT_LANG}>
                    {w.animeTitle}
                  </span>
                  <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                    {formatNumber(w.episodes.length)}
                  </span>
                </button>
              ))}
            </div>
          </div>
          {work ? (
            <div
              className={cn(
                'min-w-0 flex-col min-[456px]:flex',
                current.detail ? 'flex' : 'hidden',
              )}
            >
              <div className={cap}>
                <button
                  className="shrink-0 min-[456px]:hidden"
                  onClick={() => select({ ...current, detail: false })}
                >
                  {t('matchDialog.back')}
                </button>
                <span lang={CONTENT_LANG} className="truncate" title={work.animeTitle}>
                  {work.animeTitle}
                </span>
                <span className="ml-auto shrink-0 text-xs">
                  {t(query ? 'matchDialog.total' : 'matchDialog.suggested', {
                    count: work.episodes.length,
                  })}
                </span>
              </div>
              <div
                key={work.animeId}
                className="match-dialog-list min-h-0 overflow-y-auto overscroll-contain"
              >
                {work.episodes.map((e) => (
                  <label key={e.episodeId} className={cn(row, 'has-checked:bg-accent')}>
                    <input
                      type="radio"
                      name="match-episode"
                      className="size-4 shrink-0 dark:scheme-dark"
                      checked={e.episodeId === current.episode}
                      onChange={() =>
                        select({ work: work.animeId, detail: true, episode: e.episodeId })
                      }
                    />
                    <span lang={CONTENT_LANG} className="break-all">
                      {e.episodeTitle || t('matchDialog.unknownEpisode', { id: e.episodeId })}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-muted-foreground hidden place-self-center px-4 text-center text-sm min-[456px]:block">
              {t('matchDialog.chooseWork')}
            </p>
          )}
        </div>
      )}
    </>
  )
}
