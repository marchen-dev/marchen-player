import type {
  BrowseNode,
  BrowseVideoNode,
  MediaSourceSummary,
} from '@marchen-dev/shared/media-sources'
import type { CSSProperties } from 'react'
import type { WatchState } from './BrowseMenu'
import type { Column } from './columns'
import type { BrowseCrumb } from './state'
import type { BrowseSort, BrowseView } from './view'
import { providerHistoryKey } from '@marchen-dev/shared/media'
import { Button } from '@renderer/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdownMenu'
import { segmentedActiveClassName } from '@renderer/components/ui/tabs'
import { db } from '@renderer/database/db'
import { useBrowseScroll, useBrowseState } from '@renderer/features/player/navigation/playback'
import { describeError } from '@renderer/lib/errors'
import { CONTENT_LANG, t } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import dayjs from 'dayjs'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAtom } from 'jotai'
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorCodeOf, useBrowse } from './api'
import { BrowseMenu } from './BrowseMenu'
import { ColumnHeader } from './ColumnHeader'
import { allColumns, columnTracks, fitColumns, visibleColumns } from './columns'
import { browseViewOverridesAtom, browseWidthsAtom, mediaSourceLocationsAtom } from './state'

import { formatDuration, formatSize, pickBrowseView, visibleNodes } from './view'

interface SourceBrowserProps {
  source: MediaSourceSummary
  picker: React.ReactNode
  onManage: () => void
  onRelogin: (source: MediaSourceSummary) => void
  onPlay: (node: BrowseVideoNode, startFromBeginning?: boolean) => void
}

const scrollPositions = new Map<string, number>()
const EMPTY_TRAIL: BrowseCrumb[] = []

export function SourceBrowser({ source, picker, onManage, onRelogin, onPlay }: SourceBrowserProps) {
  const { t, i18n } = useTranslation(['mediaSources', 'common'])
  const [locations, setLocations] = useAtom(mediaSourceLocationsAtom)
  const [overrides, setOverrides] = useAtom(browseViewOverridesAtom)
  const trail = locations[source.id] ?? EMPTY_TRAIL
  const ref = trail.at(-1)?.ref ?? null
  const browse = useBrowse(source, ref)
  const errorCode = errorCodeOf(browse.error)

  const viewKey = `${source.id}:${ref ?? ''}`
  const [query, setQuery] = useBrowseState('media.query', '', viewKey)
  const [searchOpen, setSearchOpen] = useState(Boolean(query))
  const inputRef = useRef<HTMLInputElement>(null)
  const searchButtonRef = useRef<HTMLButtonElement>(null)
  const [sort, setSort] = useBrowseState<BrowseSort>('media.sort', 'default', source.id)
  const setTrail = useCallback(
    (next: BrowseCrumb[]) => {
      setSearchOpen(false)
      setQuery('')
      setLocations((current) => ({ ...current, [source.id]: next }))
    },
    [setLocations, source.id, setQuery],
  )
  const goUp = useCallback(
    (depth: number) => {
      if (depth === trail.length) return
      setTrail(trail.slice(0, depth))
    },
    [setTrail, trail],
  )

  useEffect(() => {
    if (!trail.length) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.key !== 'ArrowUp' ||
        !event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.isComposing
      )
        return
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.closest('input, textarea, select, [role="dialog"], [role="menu"]'))
      )
        return
      event.preventDefault()
      goUp(trail.length - 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goUp, trail.length])

  // 只在首次浏览时展开唯一媒体库，手动回到根目录后保留空路径。
  const only = browse.data?.nodes.length === 1 ? browse.data.nodes[0] : undefined
  useEffect(() => {
    if (locations[source.id] || only?.type !== 'collection' || source.kind === 'webdav') return
    setLocations((current) => ({ ...current, [source.id]: [{ ref: only.ref, title: only.title }] }))
  }, [locations, only, setLocations, source.id, source.kind])

  // 上次浏览的层级已被删除或移动时，逐级回退到仍然存在的上级
  useEffect(() => {
    if (errorCode === 'not_found' && trail.length > 0) goUp(trail.length - 1)
  }, [errorCode, goUp, trail.length])

  const nodes = useMemo(() => browse.data?.nodes ?? [], [browse.data])
  const view: BrowseView = overrides[viewKey] ?? pickBrowseView(nodes)
  const shown = useMemo(
    () => visibleNodes(nodes, query, sort, i18n.language),
    [nodes, query, sort, i18n.language],
  )
  const viewportRef = useRef<HTMLDivElement>(null)
  const ready = browse.isSuccess
  useBrowseScroll(
    'media.searchScroll',
    viewportRef,
    ready && !!query,
    JSON.stringify([viewKey, query]),
  )
  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el || !ready || query) return
    el.scrollTop = scrollPositions.get(viewKey) ?? 0
  }, [viewKey, ready, query])
  const watch = useWatchStates(source.id, nodes)

  const hasYear = nodes.some((node) => node.type === 'video' && node.year != null)
  const hasDuration = nodes.some((node) => node.type === 'video' && !!node.duration)
  const hasType = nodes.some((node) => node.type !== 'video' || !!node.format)
  const hasSize = nodes.some((node) => node.type === 'video' && node.size != null)
  const hasProgress = nodes.some((node) => (watch.get(node.ref)?.progress ?? 0) > 0)
  const descending = sort === 'descending' || sort.endsWith('Descending')
  const sizeSort = sort === 'sizeAscending' || sort === 'sizeDescending'
  const hasModified = nodes.some((node) => node.modifiedAt != null)
  const modifiedSort = sort === 'modifiedAscending' || sort === 'modifiedDescending'
  const rootRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [saved, setSaved] = useAtom(browseWidthsAtom)
  useLayoutEffect(() => {
    const el = rootRef.current!
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const available = {
    name: true,
    size: hasSize,
    duration: hasDuration,
    type: hasType,
    year: hasYear,
    modified: hasModified,
    progress: hasProgress,
  }
  const columns = visibleColumns(
    allColumns.filter((key) => available[key]),
    width,
  )
  const profile = columns.join('-')
  const widths = fitColumns(columns, width, saved?.[profile])
  const sorts: BrowseSort[] = ['default', 'ascending', 'descending']
  if (hasModified || modifiedSort) sorts.push('modifiedDescending', 'modifiedAscending')
  if (hasSize || sizeSort) sorts.push('sizeAscending', 'sizeDescending')
  if (hasDuration || sort.startsWith('duration'))
    sorts.push('durationAscending', 'durationDescending')
  if (hasYear || sort.startsWith('year')) sorts.push('yearDescending', 'yearAscending')
  const showHeader = view === 'list' && ready && !source.needsLogin && shown.length > 0
  const enter = (node: BrowseNode, startFromBeginning = false) => {
    // 键盘聚焦或快速滚动后立即打开条目时，scroll 事件可能尚未派发。
    if (!query && viewportRef.current) scrollPositions.set(viewKey, viewportRef.current.scrollTop)
    if (node.type === 'video') return onPlay(node, startFromBeginning)
    captureFeatureUsed('media_source', 'enter', node.type)
    setTrail([...trail, { ref: node.ref, title: node.title }])
  }

  return (
    <div
      ref={rootRef}
      style={{ '--browse-cols': columnTracks(widths) } as CSSProperties}
      className="@container flex h-full flex-col px-5"
      onMouseUp={(event) => {
        if (event.button !== 3 || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        if (trail.length) goUp(trail.length - 1)
      }}
    >
      <header className="no-drag-region flex shrink-0 items-center gap-3 py-4">
        <nav
          aria-label={t('browser.breadcrumbLabel')}
          className="flex min-w-0 flex-1 items-center gap-1 text-sm"
        >
          <Button
            variant="ghost"
            size="sm"
            className="size-8 shrink-0 p-0 text-lg"
            aria-label={t('browser.up')}
            title={t('browser.up')}
            disabled={!trail.length}
            onClick={() => goUp(trail.length - 1)}
          >
            <i className="icon-[mingcute--arrow-left-line]" aria-hidden="true" />
          </Button>
          <span className="mx-1 h-4 shrink-0 border-l" aria-hidden="true" />
          {picker}
          <Breadcrumbs trail={trail} goUp={goUp} searchOpen={searchOpen} />
        </nav>
        <div className="text-foreground/75 flex shrink-0 items-center gap-1 [&_button]:p-0 [&_button]:text-lg [&>button]:size-8">
          <label
            className={cn(
              'bg-muted text-muted-foreground focus-field mr-1 flex h-8 w-44 items-center gap-2 rounded-lg px-2.5 xl:w-52',
              !searchOpen && 'max-lg:hidden',
            )}
          >
            <i className="icon-[mingcute--search-line] shrink-0" />
            <input
              ref={inputRef}
              type="search"
              aria-label={t('browser.search')}
              placeholder={t('browser.search')}
              className="text-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => {
                if (!query) setSearchOpen(false)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
                event.preventDefault()
                event.currentTarget.blur()
                setQuery('')
                setSearchOpen(false)
                requestAnimationFrame(() => searchButtonRef.current?.focus())
              }}
            />
          </label>
          {!searchOpen && (
            <button
              ref={searchButtonRef}
              type="button"
              className="hover:bg-accent inline-flex items-center justify-center rounded-md lg:hidden"
              title={t('browser.search')}
              aria-label={t('browser.search')}
              onClick={() => {
                setSearchOpen(true)
                requestAnimationFrame(() => inputRef.current?.focus())
              }}
            >
              <i className="icon-[mingcute--search-line]" aria-hidden="true" />
            </button>
          )}
          <Button
            size="sm"
            variant="ghost"
            title={t('browser.refresh')}
            aria-label={t('browser.refresh')}
            disabled={browse.isFetching || source.needsLogin}
            onClick={() => {
              captureFeatureUsed('media_source', 'refresh')
              void browse.refetch()
            }}
          >
            <i
              className={cn(
                'icon-[mingcute--refresh-2-line] text-base',
                browse.isFetching && 'animate-spin',
              )}
              aria-hidden="true"
            />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                title={t(`browser.sort.${sort}`)}
                aria-label={t(`browser.sort.${sort}`)}
              >
                <i
                  className={
                    descending
                      ? 'icon-[mingcute--sort-descending-line]'
                      : 'icon-[mingcute--sort-ascending-line]'
                  }
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {sorts.map((value) => (
                <DropdownMenuItem key={value} onSelect={() => setSort(value)}>
                  {t(`browser.sort.${value}`)}
                  {sort === value && <i className="icon-[mingcute--check-line] ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="bg-muted mx-1 flex gap-0.5 rounded-lg p-0.5">
            {(['grid', 'list'] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant="ghost"
                aria-label={value === 'grid' ? t('browser.viewGrid') : t('browser.viewList')}
                aria-pressed={view === value}
                title={value === 'grid' ? t('browser.viewGrid') : t('browser.viewList')}
                className={cn(
                  'text-muted-foreground h-7 w-8',
                  view === value && segmentedActiveClassName,
                )}
                onClick={() => {
                  captureFeatureUsed('media_source', 'switch_view', value)
                  setOverrides((current) => ({ ...current, [viewKey]: value }))
                }}
              >
                <i
                  className={
                    value === 'grid'
                      ? 'icon-[mingcute--grid-line] text-base'
                      : 'icon-[mingcute--list-check-line] text-base'
                  }
                  aria-hidden="true"
                />
              </Button>
            ))}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                aria-label={t('overview.manage')}
                title={t('overview.manage')}
              >
                <i className="icon-[mingcute--more-3-line] text-lg" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onManage}>{t('overview.manage')}</DropdownMenuItem>
              {showHeader && (
                <DropdownMenuItem onSelect={() => setSaved({})}>
                  {t('browser.resetWidths')}
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      {showHeader && (
        <ColumnHeader
          key={profile}
          columns={columns}
          widths={widths}
          root={rootRef}
          sort={sort}
          setSort={setSort}
          save={(next) => setSaved((prev) => ({ ...prev, [profile]: next }))}
        />
      )}
      <div
        key={viewKey}
        ref={viewportRef}
        onScroll={(event) => {
          if (ready && !query) scrollPositions.set(viewKey, event.currentTarget.scrollTop)
        }}
        className="[&::-webkit-scrollbar-thumb]:bg-foreground/20 [&::-webkit-scrollbar-thumb:hover]:bg-foreground/35 -mr-5 min-h-0 flex-1 [scrollbar-gutter:stable] overflow-y-auto pr-4 pb-2 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full"
      >
        {source.needsLogin || errorCode === 'auth_failed' ? (
          <StatusPanel
            icon="icon-[mingcute--key-2-line]"
            title={t('browser.loginExpiredTitle')}
            description={t('browser.loginExpiredDescription')}
            action={
              <Button className="mt-5 rounded-full" onClick={() => onRelogin(source)}>
                {t('browser.relogin')}
              </Button>
            }
          />
        ) : browse.isError ? (
          <StatusPanel
            icon="icon-[mingcute--wifi-off-line]"
            title={t('browser.loadFailedTitle')}
            description={describeError(browse.error, t('browser.loadFailedDescription'), {
              domain: 'mediaSource',
            })}
            action={
              <Button
                className="mt-5 rounded-full"
                disabled={browse.isFetching}
                onClick={() => void browse.refetch()}
              >
                {t('common:action.retry')}
              </Button>
            }
          />
        ) : browse.isPending ? (
          <p className="text-muted-foreground p-12 text-center text-sm">{t('browser.loading')}</p>
        ) : nodes.length === 0 ? (
          <StatusPanel
            icon="icon-[mingcute--folder-line]"
            title={t('browser.emptyTitle')}
            description={t('browser.emptyDescription')}
          />
        ) : !shown.length ? (
          <p role="status" className="text-muted-foreground p-12 text-center text-sm">
            {t('browser.noResults')}
          </p>
        ) : (
          <BrowseMenu
            nodes={shown}
            watch={watch}
            sourceName={source.name}
            folder={trail.map((crumb) => crumb.title).join(' / ')}
            onOpen={enter}
          >
            {(activeRef) =>
              view === 'grid' ? (
                <BrowseGrid nodes={shown} watch={watch} onOpen={enter} activeRef={activeRef} />
              ) : (
                <BrowseList
                  columns={columns}
                  nodes={shown}
                  watch={watch}
                  onOpen={enter}
                  activeRef={activeRef}
                />
              )
            }
          </BrowseMenu>
        )}
      </div>
      {ready && !source.needsLogin && (
        <footer className="text-muted-foreground shrink-0 border-t px-3 py-3 text-xs">
          {t('overview.status.items', { count: shown.length })}
        </footer>
      )}
    </div>
  )
}

/** 用确定性主键批量查本机播放记录，显示进度；不读取服务器端的观看状态 */
function useWatchStates(sourceId: string, nodes: readonly BrowseNode[]) {
  const keys = useMemo(
    () =>
      nodes
        .filter((node) => node.type === 'video')
        .map((node) => ({ ref: node.ref, hash: providerHistoryKey(sourceId, node.ref) })),
    [nodes, sourceId],
  )
  return useLiveQuery(
    async () => {
      const records = await db.history.bulkGet(keys.map((key) => key.hash))
      // 以条目 ref 为键，浏览项不需要知道来源 id
      const states = new Map<string, WatchState>()
      records.forEach((record, index) => {
        if (!record || record.duration <= 0) return
        states.set(keys[index].ref, {
          progress: record.progress,
          duration: record.duration,
          ratio: Math.min(1, record.progress / record.duration),
        })
      })
      return states
    },
    [keys],
    new Map<string, WatchState>(),
  )
}

// 滚动条目不要设置 no-drag-region，Electron 会把滚出视口的条目也从标题栏拖动区域中扣除。
interface BrowseItemsProps {
  activeRef?: string
  nodes: readonly BrowseNode[]
  watch: Map<string, WatchState>
  onOpen: (node: BrowseNode) => void
}

export function BrowseGrid({ nodes, watch, onOpen, activeRef }: BrowseItemsProps) {
  return (
    <div
      className={cn(
        'grid gap-x-4 gap-y-6',
        nodes.every((node) => node.wide)
          ? 'grid-cols-[repeat(auto-fill,minmax(14rem,1fr))]'
          : 'grid-cols-[repeat(auto-fill,minmax(10rem,1fr))]',
      )}
    >
      {nodes.map((node, index) => {
        const state = watch.get(node.ref)
        return (
          <button
            key={node.ref}
            data-browse-index={index}
            data-active={node.ref === activeRef || undefined}
            type="button"
            className="group hover:text-primary data-active:text-primary min-w-0 text-left"
            onClick={() => onOpen(node)}
          >
            <div
              className={cn(
                'bg-muted relative overflow-hidden rounded-xl',
                node.wide ? 'aspect-video' : 'aspect-[2/3]',
              )}
            >
              <NodeImage node={node} />
              {state && state.progress > 0 && <ProgressBar ratio={state.ratio} overlay />}
            </div>
            <p className="mt-2 truncate text-sm font-medium" lang={CONTENT_LANG} title={node.title}>
              {node.title}
            </p>
            <p className="text-muted-foreground mt-0.5 truncate text-xs">{describe(node)}</p>
          </button>
        )
      })}
    </div>
  )
}

export function BrowseList({
  nodes,
  watch,
  onOpen,
  activeRef,
  columns,
}: BrowseItemsProps & { columns: Column[] }) {
  return (
    <>
      {nodes.map((node, index) => {
        const state = watch.get(node.ref)
        const video = node.type === 'video'
        const typeLabel =
          node.type === 'video'
            ? node.format?.toUpperCase() || t('mediaSources:browser.type.video')
            : describe(node) || t('mediaSources:browser.type.folder')
        const values = {
          size: video && node.size != null ? formatSize(node.size) : null,
          duration: video && node.duration ? formatDuration(node.duration) : null,
          type: typeLabel,
          year: video ? node.year : null,
          modified:
            node.modifiedAt != null ? dayjs(node.modifiedAt).format('YYYY/MM/DD HH:mm') : null,
        }
        const started = state && state.progress > 0
        return (
          <button
            key={node.ref}
            data-browse-index={index}
            data-active={node.ref === activeRef || undefined}
            type="button"
            className="even:bg-muted/60 hover:bg-foreground/[0.07] dark:hover:bg-foreground/10 data-active:bg-primary/10 focus-visible:bg-primary/10 relative grid h-[52px] w-full grid-cols-[var(--browse-preview,var(--browse-cols))] items-center rounded-lg text-left transition-colors focus-visible:-outline-offset-2"
            onClick={() => onOpen(node)}
          >
            {columns.map((id) => {
              if (id === 'name')
                return (
                  <span key={id} className="min-w-0 overflow-hidden px-3 text-left">
                    <span data-measure className="flex items-center gap-3">
                      {node.image ? (
                        <div
                          className={cn(
                            'bg-muted relative shrink-0 overflow-hidden rounded-lg',
                            node.wide ? 'aspect-video h-9' : 'aspect-[2/3] h-9 rounded-sm',
                          )}
                        >
                          <NodeImage node={node} />
                        </div>
                      ) : (
                        <span
                          className="text-muted-foreground flex size-8 shrink-0 items-center justify-center"
                          aria-hidden="true"
                        >
                          {video ? (
                            <span className="flex size-5 items-center justify-center rounded-full border-2 border-current">
                              <i className="icon-[mingcute--play-fill] ml-px text-xs" />
                            </span>
                          ) : (
                            <i className="icon-[mingcute--folder-line] text-2xl" />
                          )}
                        </span>
                      )}
                      <span className="min-w-0">
                        <span
                          className="block truncate text-sm"
                          lang={CONTENT_LANG}
                          title={node.title}
                        >
                          {node.type === 'video' && node.index !== undefined && (
                            <span className="text-muted-foreground mr-2 tabular-nums">
                              {String(node.index).padStart(2, '0')}
                            </span>
                          )}
                          {node.title}
                        </span>
                      </span>
                      {!video && (
                        <i
                          className="icon-[mingcute--right-line] text-muted-foreground ml-auto shrink-0"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </span>
                )
              if (id === 'progress')
                return (
                  <span key={id} className="flex justify-center px-2">
                    {started && (
                      <span className="text-brand-text flex w-full items-center justify-center gap-2 text-xs tabular-nums">
                        <span className="w-16 max-w-24 flex-1">
                          <ProgressBar ratio={state.ratio} />
                        </span>
                        {Math.round(state.ratio * 100)}%
                      </span>
                    )}
                  </span>
                )
              return (
                <span
                  key={id}
                  className="text-muted-foreground truncate px-2 text-center text-[13px] tabular-nums"
                >
                  <span data-measure className="inline-block">
                    {values[id]}
                  </span>
                </span>
              )
            })}
          </button>
        )
      })}
    </>
  )
}

function describe(node: BrowseNode) {
  if (node.type === 'video') {
    const parts = [
      node.duration ? formatDuration(node.duration) : undefined,
      node.size ? formatSize(node.size) : undefined,
    ].filter(Boolean)
    return parts.join(' · ')
  }
  if (node.type === 'series')
    return node.year
      ? t('mediaSources:browser.type.seriesWithYear', { year: node.year })
      : t('mediaSources:browser.type.series')
  if (node.type === 'season') return t('mediaSources:browser.type.season')
  if (node.type === 'collection') return t('mediaSources:browser.type.collection')
  return ''
}

/** 海报走 marchen://source-image 代理；加载失败时隐藏图片，露出底色和图标占位 */
function NodeImage({ node }: { node: BrowseNode }) {
  const icon =
    node.type === 'video'
      ? 'icon-[mingcute--video-line]'
      : node.type === 'folder'
        ? 'icon-[mingcute--folder-line]'
        : 'icon-[mingcute--movie-line]'
  return (
    <>
      <span className="absolute inset-0 flex items-center justify-center">
        <i className={cn(icon, 'text-muted-foreground/60 text-3xl')} aria-hidden="true" />
      </span>
      {node.image && (
        <img
          src={node.image}
          alt=""
          loading="lazy"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
          onError={(event) => {
            event.currentTarget.hidden = true
          }}
        />
      )}
    </>
  )
}

function ProgressBar({ ratio, overlay }: { ratio: number; overlay?: boolean }) {
  return (
    <span
      className={cn(
        'block h-1 overflow-hidden rounded-full',
        overlay ? 'absolute inset-x-2 bottom-2 bg-black/40' : 'bg-primary/15',
      )}
      role="progressbar"
      aria-label={t('mediaSources:browser.progressLabel')}
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span className="bg-primary block h-full" style={{ width: `${Math.round(ratio * 100)}%` }} />
    </span>
  )
}

function Breadcrumbs({
  trail,
  goUp,
  searchOpen,
}: {
  trail: BrowseCrumb[]
  goUp: (depth: number) => void
  searchOpen: boolean
}) {
  const { t } = useTranslation('mediaSources')
  const root = t('browser.root')
  const pathRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const path = pathRef.current!
    const updateEdges = () => {
      const left = path.scrollLeft > 1
      const right = path.scrollWidth - path.clientWidth - path.scrollLeft > 1
      path.style.maskImage =
        left || right
          ? `linear-gradient(to right, ${left ? 'transparent, black 14px' : 'black'}, ${right ? 'black calc(100% - 14px), transparent' : 'black'})`
          : ''
    }
    const revealCurrent = () => {
      path.scrollLeft = path.scrollWidth
      updateEdges()
    }
    // 进入目录、调整窗口或收起窄屏搜索框后，优先露出当前目录。
    revealCurrent()
    const observer = new ResizeObserver(revealCurrent)
    observer.observe(path)
    path.addEventListener('scroll', updateEdges)
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return
      const before = path.scrollLeft
      path.scrollLeft += event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1)
      if (path.scrollLeft !== before) event.preventDefault()
    }
    path.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      observer.disconnect()
      path.removeEventListener('scroll', updateEdges)
      path.removeEventListener('wheel', onWheel)
    }
  }, [trail, root])

  return (
    <div
      ref={pathRef}
      className={cn(
        'flex min-w-0 flex-1 scroll-px-4 [scrollbar-width:none] items-center gap-1 overflow-x-auto overscroll-x-contain whitespace-nowrap',
        searchOpen && 'max-lg:hidden',
      )}
    >
      <Separator />
      <button
        type="button"
        aria-current={!trail.length ? 'location' : undefined}
        className={cn(
          'shrink-0 rounded-md px-1 py-1',
          trail.length && 'text-muted-foreground hover:text-foreground',
        )}
        onClick={() => goUp(0)}
      >
        {root}
      </button>
      {trail.map((crumb, index) => (
        <Fragment key={crumb.ref}>
          <Separator />
          {index === trail.length - 1 ? (
            <span
              aria-current="location"
              className="text-foreground max-w-[calc(100%-1rem)] shrink-0 truncate px-1"
              lang={CONTENT_LANG}
              title={crumb.title}
            >
              {crumb.title}
            </span>
          ) : (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground max-w-[calc(100%-1rem)] shrink-0 truncate rounded-md px-1 py-1"
              lang={CONTENT_LANG}
              title={crumb.title}
              onClick={() => goUp(index + 1)}
            >
              {crumb.title}
            </button>
          )}
        </Fragment>
      ))}
    </div>
  )
}

function Separator() {
  return (
    <i
      className="icon-[mingcute--right-line] text-muted-foreground/60 shrink-0"
      aria-hidden="true"
    />
  )
}

function StatusPanel({
  icon,
  title,
  description,
  action,
}: {
  icon: string
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="rounded-2xl border border-dashed p-16 text-center">
      <i className={cn(icon, 'text-muted-foreground mb-4 text-4xl')} aria-hidden="true" />
      <h2 className="text-lg font-medium">{title}</h2>
      <p className="text-muted-foreground mt-2 text-sm">{description}</p>
      {action}
    </div>
  )
}
