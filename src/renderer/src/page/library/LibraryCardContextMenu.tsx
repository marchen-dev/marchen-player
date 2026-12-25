import type { DB_Library } from '@renderer/database/schemas/library'
import type { FC, ReactNode } from 'react'
import type { LibraryEntry } from './selectors'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@renderer/components/ui/menu'
import { getRevealInFileManagerLabel } from '@renderer/lib/utils'

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { hasLocalSource } from './selectors'

/** 右键菜单可触发的动作；由影视库页面统一实现，卡片只负责转发 */
export interface LibraryCardActions {
  onPlay: (item: DB_Library) => void
  onDetails: (item: DB_Library) => void
  onResetProgress: (item: DB_Library) => void
  onRevealInFolder: (item: DB_Library) => void
  onRemove: (item: DB_Library) => void
}

// 整行海报共用菜单。只在打开时构造菜单项，避免每张卡片都挂载 Radix 浮层。
export const LibraryCardContextMenu: FC<{
  entries: LibraryEntry[]
  actions: LibraryCardActions
  children: ReactNode
}> = ({ entries, actions, children }) => {
  const [target, setTarget] = useState<LibraryEntry | null>(null)
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (!open) setTarget(null)
      }}
    >
      <ContextMenuTrigger
        asChild
        onContextMenu={(event) => {
          const card = (event.target as HTMLElement).closest<HTMLElement>('[data-anime]')
          const entry =
            card && entries.find((row) => row.item.animeId === Number(card.dataset.anime))
          if (!entry) {
            event.preventDefault()
            return
          }
          setTarget(entry)
        }}
      >
        {children}
      </ContextMenuTrigger>
      {target && <CardMenu entry={target} actions={actions} />}
    </ContextMenu>
  )
}

function CardMenu({ entry, actions }: { entry: LibraryEntry; actions: LibraryCardActions }) {
  const { item, next, source } = entry
  const { t } = useTranslation('library')
  // 影视库仅 Electron 可见，平台只需区分 Windows 与 macOS；在渲染时取，随界面语言变化
  const revealLabel = getRevealInFileManagerLabel()
  // 远程 URL 播放的作品没有磁盘文件，不提供定位入口；具体路径在点击时再查 history
  const canReveal = hasLocalSource(source)

  return (
    <ContextMenuContent className="min-w-44">
      <ContextMenuItem disabled={!next} onSelect={() => actions.onPlay(item)}>
        <i className="icon-[mingcute--play-line] mr-2 size-4" />
        {next
          ? t('menu.playEpisode', { episode: String(next.episodeNumber).padStart(2, '0') })
          : t('menu.play')}
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => actions.onDetails(item)}>
        <i className="icon-[mingcute--information-line] mr-2 size-4" />
        {t('menu.details')}
      </ContextMenuItem>

      <ContextMenuSeparator />

      <ContextMenuItem onSelect={() => actions.onResetProgress(item)}>
        <i className="icon-[mingcute--refresh-2-line] mr-2 size-4" />
        {t('menu.resetProgress')}
      </ContextMenuItem>
      <ContextMenuSeparator />

      {canReveal && (
        <>
          <ContextMenuItem onSelect={() => actions.onRevealInFolder(item)}>
            <i className="icon-[mingcute--folder-open-line] mr-2 size-4" />
            {revealLabel}
          </ContextMenuItem>
          <ContextMenuSeparator />
        </>
      )}

      <ContextMenuItem
        className="text-destructive focus:text-destructive"
        onSelect={() => actions.onRemove(item)}
      >
        <i className="icon-[mingcute--delete-2-line] mr-2 size-4" />
        {t('menu.remove')}
      </ContextMenuItem>
    </ContextMenuContent>
  )
}
