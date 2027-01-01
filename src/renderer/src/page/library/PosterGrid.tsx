import type { LibraryCardActions } from './LibraryCardContextMenu'
import type { CardEvents } from './PosterCard'
import type { LibraryEntry, LibrarySort, Section } from './selectors'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdownMenu'
import { useBrowseScroll, useBrowseState } from '@renderer/features/player/navigation/playback'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from './EmptyState'
import { LibraryCardContextMenu } from './LibraryCardContextMenu'
import { PosterCard } from './PosterCard'
import { useRowThumbnails } from './preview'
import { filterLibrary } from './selectors'

interface ShelfProps extends CardEvents {
  entries: LibraryEntry[]
  actions: LibraryCardActions
}
function WatchingRow({
  entries,
  rail = false,
  ...events
}: CardEvents & { entries: LibraryEntry[]; rail?: boolean }) {
  const images = useRowThumbnails(entries, rail)
  return entries.map((entry, index) => (
    <PosterCard
      key={entry.item.animeId}
      entry={entry}
      wide
      eager={rail && index < 5}
      thumbnail={entry.next?.fileHash ? images?.get(entry.next.fileHash) : null}
      {...events}
    />
  ))
}

export function Rail({
  section,
  entries,
  actions,
  onAll,
  ...events
}: ShelfProps & { section: Section; onAll: () => void }) {
  const { t } = useTranslation('library')
  const railRef = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  const measure = useCallback(() => {
    const el = railRef.current
    if (!el) return
    const left = el.scrollLeft > 1
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])
  useLayoutEffect(() => {
    const el = railRef.current
    if (!el) return
    const resize = new ResizeObserver(measure)
    resize.observe(el)
    measure()
    return () => resize.disconnect()
  }, [measure, entries])
  const shift = (dir: number) => {
    const el = railRef.current
    if (!el) return
    const step = Number.parseFloat(getComputedStyle(el).getPropertyValue('--columns'))
    const width =
      el.children[1] instanceof HTMLElement
        ? el.children[1].offsetLeft - (el.children[0] as HTMLElement).offsetLeft
        : el.clientWidth
    el.scrollBy({
      left: dir * width * step,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
    })
  }
  return (
    <section className="library-section">
      <h2>
        <button onClick={onAll}>
          {t(`shelf.${section}`)}
          <i className="icon-[mingcute--right-line]" />
        </button>
      </h2>
      <div className="library-strip" data-wide="true">
        <LibraryCardContextMenu entries={entries} actions={actions}>
          <div className="library-rail" ref={railRef} onScroll={measure}>
            <WatchingRow entries={entries} rail {...events} />
          </div>
        </LibraryCardContextMenu>
        <button
          className="library-arrow prev"
          aria-label={t('shelf.prev')}
          onClick={() => shift(-1)}
          disabled={!edges.left}
        >
          <i className="icon-[mingcute--left-line]" />
        </button>
        <button
          className="library-arrow next"
          aria-label={t('shelf.next')}
          onClick={() => shift(1)}
          disabled={!edges.right}
        >
          <i className="icon-[mingcute--right-line]" />
        </button>
      </div>
    </section>
  )
}

function SortMenu({
  order,
  onChange,
}: {
  order: LibrarySort
  onChange: (value: LibrarySort) => void
}) {
  const { t } = useTranslation('library')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="library-sort library-sort-trigger">
        <i className="icon-[mingcute--sort-descending-line]" aria-hidden="true" />
        {t(`shelf.${order}`)}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {(['added', 'recent', 'name'] as const).map((value) => (
          <DropdownMenuCheckboxItem
            key={value}
            checked={order === value}
            onSelect={() => {
              if (value !== order) captureFeatureUsed('library', 'sort_change', value)
              onChange(value)
            }}
          >
            {t(`shelf.${value}`)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AllTitles({ entries, ...props }: ShelfProps) {
  const { t } = useTranslation('library')
  const [order, setOrder] = useBrowseState<LibrarySort>('library.order', 'added')
  const rows = useSortedEntries(entries, order, '', 'added')
  return (
    <section className="library-section">
      <div className="library-all-heading">
        <h2>{t('shelf.all')}</h2>
        <small>{t('shelf.count', { count: rows.length })}</small>
        <SortMenu order={order} onChange={setOrder} />
      </div>
      <TitleGrid entries={rows} wide={false} {...props} />
    </section>
  )
}

function useSortedEntries(
  entries: LibraryEntry[],
  order: LibrarySort,
  query: string,
  initial: LibrarySort,
) {
  const { i18n } = useTranslation('library')
  return useMemo(() => {
    if (!query && order === initial) return entries
    const byId = new Map(entries.map((e) => [e.item.animeId, e]))
    return filterLibrary(
      entries.map((e) => e.item),
      query,
      order,
      i18n.language,
    ).map((s) => byId.get(s.animeId)!)
  }, [entries, query, order, initial, i18n.language])
}

function TitleGrid({ entries, actions, wide, ...events }: ShelfProps & { wide: boolean }) {
  const gridRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState({ columns: 6, offset: 0, height: 330 })
  // 和横幅、继续观看共用滚动容器。列数由容器查询决定，行高取实际卡片尺寸。
  useLayoutEffect(() => {
    const el = gridRef.current
    const parent = el?.closest<HTMLElement>('.library-main,.library-results')
    if (!el || !parent) return
    const measure = () => {
      if (!el.clientWidth) return
      const columns = Number(getComputedStyle(el).getPropertyValue('--columns'))
      const offset = Math.round(
        el.getBoundingClientRect().top - parent.getBoundingClientRect().top + parent.scrollTop,
      )
      const height = el.querySelector('.library-grid-row')?.getBoundingClientRect().height
      setLayout((prev) => {
        const size = height || prev.height
        return prev.columns === columns && prev.offset === offset && prev.height === size
          ? prev
          : { columns, offset, height: size }
      })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    for (const child of parent.children) observer.observe(child)
    measure()
    return () => observer.disconnect()
  }, [entries, layout.columns])
  const { columns, offset, height } = layout
  const virtual = useVirtualizer({
    count: Math.ceil(entries.length / columns),
    getScrollElement: () =>
      gridRef.current?.closest<HTMLElement>('.library-main,.library-results') ?? null,
    estimateSize: () => height,
    scrollMargin: offset,
    overscan: 2,
  })
  useLayoutEffect(() => virtual.measure(), [virtual, height])
  return (
    <LibraryCardContextMenu entries={entries} actions={actions}>
      <div
        className="library-grid"
        data-wide={wide}
        ref={gridRef}
        style={{ height: virtual.getTotalSize() }}
      >
        {virtual.getVirtualItems().map((row) => {
          const start = row.index * columns
          return (
            <div
              key={row.key}
              className="library-grid-row"
              style={{ transform: `translateY(${row.start - offset}px)` }}
            >
              {wide ? (
                <WatchingRow entries={entries.slice(start, start + columns)} {...events} />
              ) : (
                entries
                  .slice(start, start + columns)
                  .map((entry) => (
                    <PosterCard
                      key={entry.item.animeId}
                      entry={entry}
                      wide={false}
                      eager={row.index === 0}
                      {...events}
                    />
                  ))
              )}
            </div>
          )
        })}
      </div>
    </LibraryCardContextMenu>
  )
}

export function PosterGrid({
  entries,
  section,
  onBack,
  ...props
}: ShelfProps & { section: Section; onBack: () => void }) {
  const { t } = useTranslation('library')
  const [order, setOrder] = useBrowseState<LibrarySort>('library.watchingOrder', 'recent')
  const [query, setQuery] = useBrowseState('library.query', '')
  const gridRef = useRef<HTMLElement>(null)
  useBrowseScroll('library.results', gridRef, true)
  const resetScroll = () => gridRef.current?.scrollTo(0, 0)
  const rows = useSortedEntries(entries, order, query, 'recent')
  return (
    <section className="library-results" ref={gridRef}>
      <div className="library-bar">
        <button
          className="library-back"
          aria-label={t('detail.back')}
          title={t('detail.back')}
          onClick={onBack}
        >
          <i className="icon-[mingcute--left-line]" />
        </button>
        <h2>{t(`shelf.${section}`)}</h2>
        <small>{t('shelf.count', { count: rows.length })}</small>
        <label className="library-search focus-field">
          <i className="icon-[mingcute--search-line]" />
          <input
            type="search"
            placeholder={t('shelf.search')}
            aria-label={t('shelf.search')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              resetScroll()
            }}
          />
        </label>

        <SortMenu
          order={order}
          onChange={(value) => {
            setOrder(value)
            resetScroll()
          }}
        />
      </div>
      {!rows.length ? (
        <EmptyState variant="no-match" />
      ) : (
        <TitleGrid entries={rows} wide {...props} />
      )}
    </section>
  )
}
