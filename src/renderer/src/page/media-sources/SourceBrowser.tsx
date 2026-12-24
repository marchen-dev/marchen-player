import type { BrowseNode, BrowseVideoNode, MediaSourceSummary } from '@marchen/shared/media-sources'
import type { WatchState } from './BrowseMenu'
import type { BrowseCrumb } from './state'
import type { BrowseSort, BrowseView } from './view'
import { providerHistoryKey } from '@marchen/shared/media'
import { Button } from '@renderer/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdownMenu'
import { segmentedActiveClassName } from '@renderer/components/ui/tabs'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@renderer/components/ui/Tooltip'
import { db } from '@renderer/database/db'
import { describeError } from '@renderer/lib/errors'
import { CONTENT_LANG, t } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { isCompleted } from '@renderer/services/player-runtime/history/playback-history-adapter'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAtom } from 'jotai'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { errorCodeOf, useBrowse } from './api'
import { BrowseMenu } from './BrowseMenu'
import { browseViewOverridesAtom, mediaSourceLocationsAtom } from './state'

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

  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<BrowseSort>('default')
  const setTrail = useCallback(
    (next: BrowseCrumb[]) => {
      setQuery('')
      setLocations((current) => ({ ...current, [source.id]: next }))
    },
    [setLocations, source.id],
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
    if (errorCode === 'not_found' && trail.length > 0)
      setLocations((current) => ({ ...current, [source.id]: trail.slice(0, -1) }))
  }, [errorCode, setLocations, source.id, trail])

  const nodes = useMemo(() => browse.data?.nodes ?? [], [browse.data])
  const viewKey = `${source.id}:${ref ?? ''}`
  const view: BrowseView = overrides[viewKey] ?? pickBrowseView(nodes)
  const shown = useMemo(
    () => visibleNodes(nodes, query, sort, i18n.language),
    [nodes, query, sort, i18n.language],
  )
  const viewportRef = useRef<HTMLDivElement>(null)
  const ready = browse.isSuccess
  useLayoutEffect(() => {
    const el = viewportRef.current
    if (!el || !ready) return
    el.scrollTop = query ? 0 : (scrollPositions.get(viewKey) ?? 0)
  }, [viewKey, ready, query])
  const watch = useWatchStates(source.id, nodes)

  const enter = (node: BrowseNode, startFromBeginning = false) => {
    // 键盘聚焦或快速滚动后立即打开条目时，scroll 事件可能尚未派发。
    if (!query && viewportRef.current) scrollPositions.set(viewKey, viewportRef.current.scrollTop)
    if (node.type === 'video') return onPlay(node, startFromBeginning)
    captureFeatureUsed('media_source', 'enter', node.type)
    setTrail([...trail, { ref: node.ref, title: node.title }])
  }

  return (
    <div
      className="mx-auto flex h-full max-w-[100rem] flex-col px-[4%]"
      onMouseUp={(event) => {
        if (event.button !== 3 || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        if (trail.length) goUp(trail.length - 1)
      }}
    >
      <header className="no-drag-region flex shrink-0 items-center justify-between gap-3 border-b py-5">
        <nav
          aria-label={t('browser.breadcrumbLabel')}
          className="flex min-w-0 items-center gap-1 overflow-x-auto text-sm"
        >
          {picker}
          <span className="mx-2 h-4 shrink-0 border-l" aria-hidden="true" />
          <Crumb root label={t('browser.root')} current={!trail.length} onClick={() => goUp(0)} />
          {trail.length > 3 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="ghost" aria-label={t('browser.breadcrumbLabel')}>
                  <i className="icon-[mingcute--more-3-line] text-base" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="max-h-72 max-w-72 overflow-y-auto">
                {trail.slice(0, -2).map((crumb, index) => (
                  <DropdownMenuItem key={crumb.ref} onSelect={() => goUp(index + 1)}>
                    <span className="truncate" lang={CONTENT_LANG}>
                      {crumb.title}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {trail.map((crumb, index) =>
            trail.length > 3 && index < trail.length - 2 ? null : (
              <span key={crumb.ref} className="flex min-w-0 items-center gap-1">
                <Separator />
                <Crumb
                  label={crumb.title}
                  current={index === trail.length - 1}
                  onClick={() => goUp(index + 1)}
                />
              </span>
            ),
          )}
        </nav>
        <div className="flex shrink-0 items-center gap-1">
          <label className="bg-muted text-muted-foreground focus-field flex h-9 w-40 items-center gap-2 rounded-lg px-3">
            <i className="icon-[mingcute--search-line] shrink-0" />
            <input
              type="search"
              aria-label={t('browser.search')}
              placeholder={t('browser.search')}
              className="text-foreground min-w-0 flex-1 bg-transparent text-sm outline-none"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Button
            size="sm"
            variant="ghost"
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
          <Button
            size="sm"
            variant="ghost"
            aria-label={t('overview.manage')}
            title={t('overview.manage')}
            onClick={onManage}
          >
            <i className="icon-[mingcute--more-3-line] text-lg" />
          </Button>
        </div>
      </header>
      <div className="no-drag-region flex shrink-0 items-center gap-3 py-4">
        <DirectoryTitle key={viewKey} title={trail.at(-1)?.title ?? source.name} />
        {ready && (
          <span className="text-muted-foreground shrink-0 text-xs">
            {t('overview.status.items', { count: shown.length })}
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-2">
                <i
                  className={
                    sort === 'descending'
                      ? 'icon-[mingcute--sort-descending-line]'
                      : 'icon-[mingcute--sort-ascending-line]'
                  }
                />
                {t(`browser.sort.${sort}`)}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {(['default', 'ascending', 'descending'] as const).map((value) => (
                <DropdownMenuItem key={value} onSelect={() => setSort(value)}>
                  {t(`browser.sort.${value}`)}
                  {sort === value && <i className="icon-[mingcute--check-line] ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="bg-muted flex rounded-xl p-1">
            {(['grid', 'list'] as const).map((value) => (
              <Button
                key={value}
                size="sm"
                variant="ghost"
                aria-label={value === 'grid' ? t('browser.viewGrid') : t('browser.viewList')}
                aria-pressed={view === value}
                className={view === value ? segmentedActiveClassName : undefined}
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
        </div>
      </div>

      <div
        key={viewKey}
        ref={viewportRef}
        onScroll={(event) => {
          if (ready && !query) scrollPositions.set(viewKey, event.currentTarget.scrollTop)
        }}
        className={cn(
          '[&::-webkit-scrollbar-thumb]:bg-foreground/20 [&::-webkit-scrollbar-thumb:hover]:bg-foreground/35 min-h-0 [scrollbar-gutter:stable] overflow-y-auto [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full',
          view === 'list' && ready && !source.needsLogin && shown.length > 0
            ? 'mb-6 rounded-2xl border [&::-webkit-scrollbar-track]:my-3'
            : '-mr-4 flex-1 pr-3 pb-8',
        )}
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
                <BrowseList nodes={shown} watch={watch} onOpen={enter} activeRef={activeRef} />
              )
            }
          </BrowseMenu>
        )}
      </div>
    </div>
  )
}

/** 用确定性主键批量查本机播放记录，显示进度和已看完；不读取服务器端的观看状态 */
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
          done: isCompleted(record.progress, record.duration),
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
              {state?.done && (
                <span className="bg-background/85 absolute top-2 right-2 rounded-md px-1.5 py-0.5 text-[11px] font-medium">
                  {t('mediaSources:browser.watched')}
                </span>
              )}
              {state && !state.done && <ProgressBar ratio={state.ratio} overlay />}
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

export function BrowseList({ nodes, watch, onOpen, activeRef }: BrowseItemsProps) {
  return (
    <>
      {nodes.map((node, index) => {
        const state = watch.get(node.ref)
        const video = node.type === 'video'
        return (
          <button
            key={node.ref}
            data-browse-index={index}
            data-active={node.ref === activeRef || undefined}
            type="button"
            className="hover:bg-accent/60 data-active:bg-accent/60 flex w-full items-center gap-4 border-b px-4 py-3 text-left transition-colors last:border-0"
            onClick={() => onOpen(node)}
          >
            {node.image ? (
              <div
                className={cn(
                  'bg-muted relative shrink-0 overflow-hidden rounded-lg',
                  node.wide ? 'aspect-video w-28' : 'aspect-[2/3] w-12',
                )}
              >
                <NodeImage node={node} />
              </div>
            ) : (
              <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
                <i
                  className={cn(
                    video ? 'icon-[mingcute--video-line]' : 'icon-[mingcute--folder-line]',
                    'text-muted-foreground text-lg',
                  )}
                  aria-hidden="true"
                />
              </span>
            )}
            <span className="min-w-0 flex-1">
              <span
                className="block truncate text-sm font-medium"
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
              {describe(node) && (
                <span className="text-muted-foreground mt-0.5 block truncate text-xs">
                  {describe(node)}
                </span>
              )}
              {state && !state.done && (
                <span className="mt-1.5 block w-40">
                  <ProgressBar ratio={state.ratio} />
                </span>
              )}
            </span>
            {state?.done && (
              <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
                <i className="icon-[mingcute--check-circle-line]" aria-hidden="true" />
                {t('mediaSources:browser.watched')}
              </span>
            )}
            {!video && (
              <i
                className="icon-[mingcute--right-line] text-muted-foreground shrink-0"
                aria-hidden="true"
              />
            )}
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
        overlay ? 'absolute inset-x-2 bottom-2 bg-black/40' : 'bg-muted',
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

function DirectoryTitle({ title }: { title: string }) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [open, setOpen] = useState(false)
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip
        open={open}
        onOpenChange={(next) => {
          const el = titleRef.current
          setOpen(next && !!el && el.scrollWidth > el.clientWidth)
        }}
      >
        <TooltipTrigger asChild>
          <h1 ref={titleRef} lang={CONTENT_LANG} className="min-w-0 truncate text-xl font-semibold">
            {title}
          </h1>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          align="start"
          lang={CONTENT_LANG}
          className="max-w-[min(32rem,80vw)] leading-5 wrap-anywhere"
        >
          {title}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function Crumb({
  root = false,
  label,
  current,
  onClick,
}: {
  label: string
  root?: boolean
  current?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-current={current ? 'location' : undefined}
      className={cn(
        'max-w-48 min-w-0 truncate rounded-md px-1.5 py-1 transition-colors',
        root && 'shrink-0',
        current ? 'text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
      )}
      lang={root ? undefined : CONTENT_LANG}
      title={label}
      onClick={onClick}
    >
      {label}
    </button>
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
