import type { MediaSourceKind, MediaSourceSummary } from '@marchen-dev/shared/media-sources'
import { MEDIA_SOURCE_KIND_LABELS } from '@marchen-dev/shared/media-sources'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@renderer/components/ui/dropdownMenu'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@renderer/components/ui/menu'
import { describeError } from '@renderer/lib/errors'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { useTranslation } from 'react-i18next'
import { useBrowse } from './api'

const KIND_ICON: Record<MediaSourceKind, string> = {
  webdav: 'icon-[mingcute--folder-2-line]',
  jellyfin: 'icon-[mingcute--server-line]',
  emby: 'icon-[mingcute--server-line]',
}

export interface SourceCardActions {
  onOpen: (source: MediaSourceSummary) => void
  onEdit: (source: MediaSourceSummary) => void
  onRelogin: (source: MediaSourceSummary) => void
  onRemove: (source: MediaSourceSummary) => void
}

interface SourcesOverviewProps {
  sources: MediaSourceSummary[]
  onAdd: () => void
  actions: SourceCardActions
}

export function SourcePicker({
  sources,
  source,
  onAdd,
  onManage,
  onOpen,
}: Pick<SourcesOverviewProps, 'sources' | 'onAdd'> & {
  source: MediaSourceSummary
  onManage: () => void
  onOpen: SourceCardActions['onOpen']
}) {
  const { t } = useTranslation('mediaSources')
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="max-w-44 shrink-0 gap-2" title={source.name}>
          <i className={cn(KIND_ICON[source.kind], 'shrink-0 text-lg')} />
          <span lang={CONTENT_LANG} className="truncate font-semibold">
            {source.name}
          </span>
          <i className="icon-[mingcute--down-small-line] shrink-0 text-base" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64 rounded-xl p-1.5">
        <div className="max-h-[45vh] overflow-y-auto">
          {sources.map((item) => (
            <DropdownMenuItem className="gap-2 py-2" key={item.id} onSelect={() => onOpen(item)}>
              <i
                className={cn(
                  item.id === source.id ? 'icon-[mingcute--check-line]' : KIND_ICON[item.kind],
                  'shrink-0 text-base',
                )}
              />
              <span className="min-w-0 truncate" lang={CONTENT_LANG} title={item.url}>
                {item.name}
              </span>
              {item.name !== MEDIA_SOURCE_KIND_LABELS[item.kind] && (
                <span className="text-muted-foreground ml-auto text-xs">
                  {MEDIA_SOURCE_KIND_LABELS[item.kind]}
                </span>
              )}
            </DropdownMenuItem>
          ))}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="py-2" onSelect={onAdd}>
          <i className="icon-[mingcute--add-line] mr-2 size-4" />
          {t('overview.add')}
        </DropdownMenuItem>
        <DropdownMenuItem className="py-2" onSelect={onManage}>
          <i className="icon-[mingcute--settings-1-line] mr-2 size-4" />
          {t('overview.manage')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function SourcesOverview({
  sources,
  onAdd,
  actions,
  onClose,
}: SourcesOverviewProps & { onClose: () => void }) {
  const { t } = useTranslation('mediaSources')
  const add = (
    <Button className="rounded-full" onClick={onAdd}>
      <i className="icon-[mingcute--add-line] mr-2" />
      {t('overview.add')}
    </Button>
  )
  if (!sources.length)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 px-8 text-center">
        <i className="icon-[mingcute--server-line] text-muted-foreground text-4xl" />
        <h2 className="text-lg font-medium">{t('overview.emptyTitle')}</h2>
        <p className="text-muted-foreground max-w-md text-sm">{t('overview.emptyDescription')}</p>
        {add}
      </div>
    )
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('overview.manage')}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[55vh] divide-y overflow-y-auto">
          {sources.map((source) => (
            <SourceCard key={source.id} source={source} actions={actions} />
          ))}
        </div>
        <div className="flex justify-end">{add}</div>
      </DialogContent>
    </Dialog>
  )
}

function SourceCard({
  source,
  actions,
}: {
  source: MediaSourceSummary
  actions: SourceCardActions
}) {
  const { t } = useTranslation(['mediaSources', 'common'])
  // 根目录查询兼作连接状态探测，结果也会被浏览页直接复用
  const root = useBrowse(source, null)
  const status = source.needsLogin
    ? { tone: 'warn', text: t('overview.status.needsLogin') }
    : root.isError
      ? {
          tone: 'error',
          text: describeError(root.error, t('overview.status.failed'), { domain: 'mediaSource' }),
        }
      : root.isPending
        ? { tone: 'muted', text: t('overview.status.connecting') }
        : {
            tone: 'ok',
            text:
              source.kind === 'webdav'
                ? t('overview.status.items', { count: root.data.nodes.length })
                : t('overview.status.libraries', { count: root.data.nodes.length }),
          }

  const open = () => (source.needsLogin ? actions.onRelogin(source) : actions.onOpen(source))

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <article className="no-drag-region flex items-center gap-1 py-3">
          <button
            type="button"
            onClick={open}
            className="hover:bg-accent flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left"
          >
            <i className={cn(KIND_ICON[source.kind], 'shrink-0 text-xl')} />
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex items-baseline gap-2.5">
                <span
                  lang={CONTENT_LANG}
                  title={source.name}
                  className="truncate text-sm font-medium"
                >
                  {source.name}
                </span>
                <span
                  title={status.text}
                  className={cn(
                    'max-w-[55%] shrink-0 truncate text-xs',
                    status.tone === 'error' ? 'text-destructive' : 'text-muted-foreground',
                  )}
                >
                  {status.text}
                </span>
              </span>
              <span
                title={source.url}
                className="text-muted-foreground truncate text-[13px] leading-5"
              >
                {source.url}
              </span>
            </span>
          </button>
          {source.needsLogin ? (
            <Button size="sm" variant="ghost" onClick={() => actions.onRelogin(source)}>
              {t('overview.relogin')}
            </Button>
          ) : (
            root.isError && (
              <Button size="sm" variant="ghost" onClick={() => void root.refetch()}>
                {t('common:action.retry')}
              </Button>
            )
          )}
          <Button
            size="sm"
            variant="ghost"
            title={t('overview.menu.edit')}
            aria-label={t('overview.menu.edit')}
            onClick={() => actions.onEdit(source)}
          >
            <i className="icon-[mingcute--edit-2-line] text-base" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            title={t('overview.menu.remove')}
            aria-label={t('overview.menu.remove')}
            onClick={() => actions.onRemove(source)}
          >
            <i className="icon-[mingcute--delete-2-line] text-base" />
          </Button>
        </article>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-40">
        <ContextMenuItem disabled={source.needsLogin} onSelect={() => actions.onOpen(source)}>
          <i className="icon-[mingcute--folder-open-line] mr-2 size-4" />
          {t('overview.menu.browse')}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => actions.onEdit(source)}>
          <i className="icon-[mingcute--edit-2-line] mr-2 size-4" />
          {t('overview.menu.edit')}
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => actions.onRelogin(source)}>
          <i className="icon-[mingcute--key-2-line] mr-2 size-4" />
          {t('overview.menu.relogin')}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:text-destructive"
          onSelect={() => actions.onRemove(source)}
        >
          <i className="icon-[mingcute--delete-2-line] mr-2 size-4" />
          {t('overview.menu.remove')}
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}
