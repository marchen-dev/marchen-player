import type { BrowseNode, BrowseVideoNode } from '@marchen-dev/shared/media-sources'
import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@renderer/components/ui/menu'
import { toast } from '@renderer/components/ui/toast'
import { CONTENT_LANG } from '@renderer/lib/i18n'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatDuration, formatSize } from './view'

export interface WatchState {
  progress: number
  duration: number
  ratio: number
}

interface BrowseMenuProps {
  nodes: readonly BrowseNode[]
  watch: Map<string, WatchState>
  sourceName: string
  folder: string
  onOpen: (node: BrowseNode, startFromBeginning?: boolean) => void
  children: (activeRef?: string) => ReactNode
}

// 整个目录共用一个菜单，避免大目录为每个文件创建浮层。
export function BrowseMenu({
  nodes,
  watch,
  sourceName,
  folder,
  onOpen,
  children,
}: BrowseMenuProps) {
  const { t } = useTranslation(['mediaSources', 'common'])
  const [target, setTarget] = useState<BrowseNode | null>(null)
  const [details, setDetails] = useState<BrowseVideoNode | null>(null)
  const state = target && watch.get(target.ref)
  const resume = state && state.progress < state.duration && state.progress > 0 ? formatDuration(state.progress) : null

  const copyName = async (name: string) => {
    try {
      await navigator.clipboard.writeText(name)
      toast({ title: t('item.copied') })
    } catch (error) {
      reportOperationalError('player', 'media_source_copy_name', error)
      toast({ title: t('common:copyFailed'), variant: 'destructive' })
    }
  }

  return (
    <>
      <ContextMenu
        onOpenChange={(open) => {
          if (!open) setTarget(null)
        }}
      >
        <ContextMenuTrigger
          asChild
          onContextMenu={(event) => {
            const item = (event.target as Element).closest<HTMLElement>('[data-browse-index]')
            const node = item && nodes[Number(item.dataset.browseIndex)]
            if (!node) {
              event.preventDefault()
              return
            }
            setTarget(node)
          }}
        >
          <div>{children(target?.ref)}</div>
        </ContextMenuTrigger>
        {target && (
          <ContextMenuContent className="min-w-44">
            <ContextMenuItem onSelect={() => onOpen(target)}>
              <i
                className={
                  target.type === 'video'
                    ? 'icon-[mingcute--play-line] mr-2 size-4'
                    : 'icon-[mingcute--folder-open-line] mr-2 size-4'
                }
              />
              {target.type !== 'video'
                ? t('item.open')
                : resume
                  ? t('item.resume', { time: resume })
                  : t('item.play')}
            </ContextMenuItem>
            {target.type === 'video' && resume && (
              <ContextMenuItem onSelect={() => onOpen(target, true)}>
                <i className="icon-[mingcute--refresh-2-line] mr-2 size-4" />
                {t('item.restart')}
              </ContextMenuItem>
            )}
            <ContextMenuSeparator />
            <ContextMenuItem onSelect={() => void copyName(target.title)}>
              <i className="icon-[mingcute--copy-2-line] mr-2 size-4" />
              {t('item.copyName')}
            </ContextMenuItem>
            {target.type === 'video' && (
              <ContextMenuItem onSelect={() => setDetails(target)}>
                <i className="icon-[mingcute--information-line] mr-2 size-4" />
                {t('item.details')}
              </ContextMenuItem>
            )}
          </ContextMenuContent>
        )}
      </ContextMenu>
      {details && (
        <VideoDetails
          node={details}
          state={watch.get(details.ref)}
          sourceName={sourceName}
          folder={folder}
          onClose={() => setDetails(null)}
        />
      )}
    </>
  )
}

function VideoDetails({
  node,
  state,
  sourceName,
  folder,
  onClose,
}: {
  node: BrowseVideoNode
  state?: WatchState
  sourceName: string
  folder: string
  onClose: () => void
}) {
  const { t } = useTranslation('mediaSources')
  const duration = state?.duration ?? node.duration
  const rows = [
    [t('item.size'), node.size != null ? formatSize(node.size) : undefined],
    [t('item.duration'), duration ? formatDuration(duration) : undefined],
    [
      t('item.progress'),
      state && state.progress > 0
        ? t('item.progressValue', {
            time: formatDuration(state.progress),
            duration: formatDuration(state.duration),
          })
        : undefined,
    ],
    [t('item.source'), sourceName],
    [t('item.folder'), folder || t('browser.root')],
  ]
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{t('item.details')}</DialogTitle>
        </DialogHeader>
        <div className="max-h-[65vh] min-w-0 overflow-y-auto text-sm wrap-anywhere select-text">
          <p lang={CONTENT_LANG} className="mb-5 font-medium">
            {node.title}
          </p>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-3">
            {rows.map(
              ([label, value]) =>
                value && (
                  <div className="contents" key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd lang={CONTENT_LANG}>{value}</dd>
                  </div>
                ),
            )}
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  )
}
