import type { DanmakuListRow } from '@renderer/features/player/danmaku/danmaku-list'
import { formatTime } from '@marchen-dev/player-ui/lib/format-time'
import { usePlayerSettings } from '@renderer/atoms/settings/player'
import { DialogSearch } from '@renderer/components/modules/player/DialogSearch'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { ScrollArea } from '@renderer/components/ui/scrollArea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select'
import { blockDanmakuByText } from '@renderer/features/player/danmaku/block-danmaku-action'
import {
  createDanmakuBlocker,
  describeBlockHit,
} from '@renderer/features/player/danmaku/danmaku-block'
import {
  buildDanmakuList,
  filterDanmakuList,
  findCurrentRowIndex,
} from '@renderer/features/player/danmaku/danmaku-list'
import { CONTENT_LANG, formatNumber } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime'
import { usePauseForDialog, usePlaybackClock } from '@renderer/services/player-runtime/context'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useTranslationLookup } from '@renderer/services/translation/use-translation-lookup'
import { useVirtualizer } from '@tanstack/react-virtual'
import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'

import { useTranslation } from 'react-i18next'
import { useDanmakuSourceConfig } from '../../../danmaku-source-context'
import { EntryRow } from '../../../EntryRow'

const ALL_SOURCES = '__all__'
/** 单行弹幕的估算高度，长文本换行后由虚拟列表实测修正 */
const ESTIMATED_ROW_HEIGHT = 36
const CURRENT_ROW_REFRESH_INTERVAL = 500

/** 「来源与规则」卡片里的入口行：显示实际在用的弹幕总数，点击后弹窗查看全部弹幕 */
export const DanmakuList = memo(() => {
  const { t } = useTranslation('danmaku')
  const { danmaku } = useDanmakuSourceConfig()
  const [open, setOpen] = useState(false)
  // 条数与弹窗内保持同一口径（已勾选来源、应用偏移后实际会显示的弹幕），不受繁简开关影响
  const total = useMemo(
    () => buildDanmakuList(danmaku, { simplified: false }).rows.length,
    [danmaku],
  )

  return (
    <>
      <EntryRow
        label={t('list.title')}
        summary={
          total === 0 ? t('list.empty') : t('source.itemCount', { total: formatNumber(total) })
        }
        disabled={total === 0}
        onClick={() => {
          captureFeatureUsed('danmaku_list', 'open', total)
          setOpen(true)
        }}
      />
      <DanmakuListDialog open={open} onOpenChange={setOpen} />
    </>
  )
})

interface DanmakuListDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/**
 * 弹窗渲染在设置侧栏内部并保持侧栏打开：关闭后回到原位置，
 * 播放器快捷键也继续处于被面板屏蔽的状态，方向键和空格不会误触发快进或暂停。
 */
const DanmakuListDialog = ({ open, onOpenChange }: DanmakuListDialogProps) => {
  usePauseForDialog(open)
  const portalContainer = usePlayerPortalContainer()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        container={portalContainer}
        className="flex h-[680px] max-h-[85dvh] w-[94vw] flex-col p-4 sm:max-w-[760px] sm:p-6"
        aria-describedby={undefined}
      >
        {/* 内容仅在弹窗打开时挂载，关闭期间不保留数千行的派生数据 */}
        <DanmakuListBody />
      </DialogContent>
    </Dialog>
  )
}

const DanmakuListBody = () => {
  const { t } = useTranslation('danmaku')
  const { danmaku } = useDanmakuSourceConfig()
  const [{ danmakuBlock, enableTraditionalToSimplified, danmakuTranslation }] = usePlayerSettings()
  const translationEnabled = danmakuTranslation.enabled
  const clock = usePlaybackClock()
  const portalContainer = usePlayerPortalContainer()
  const [keyword, setKeyword] = useState('')
  // 输入框即时响应，过滤数千行的工作延后，避免连续输入时卡顿
  const deferredKeyword = useDeferredValue(keyword)
  const [sourceId, setSourceId] = useState(ALL_SOURCES)

  // 与屏幕使用同一个判定函数；规则变化（包括在本列表里屏蔽）后整表重新派生
  const blocker = useMemo(() => createDanmakuBlocker(danmakuBlock), [danmakuBlock])
  const list = useMemo(
    () => buildDanmakuList(danmaku, { simplified: enableTraditionalToSimplified, blocker }),
    [blocker, danmaku, enableTraditionalToSimplified],
  )
  // 与画面使用同一份译文表；查询函数随译文的产生按固定间隔更新
  const translate = useTranslationLookup(translationEnabled)
  // 没有输入关键词时过滤结果与译文无关，避免译文每次刷新都重算数千行
  const searchTranslate = deferredKeyword.trim() ? translate : undefined
  const rows = useMemo(
    () =>
      filterDanmakuList(list.rows, {
        keyword: deferredKeyword,
        sourceId: sourceId === ALL_SOURCES ? undefined : sourceId,
        translate: searchTranslate,
      }),
    [deferredKeyword, list.rows, searchTranslate, sourceId],
  )
  const showSource = list.sources.length > 1
  const filtered = rows.length !== list.rows.length

  const scrollRef = useRef<HTMLDivElement>(null)
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    getItemKey: (index) => rows[index].key,
    overscan: 12,
  })

  // 定时采样播放时间，高亮行由采样值派生，跟随播放进度移动
  const [now, setNow] = useState(() => clock.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(clock.now()), CURRENT_ROW_REFRESH_INTERVAL)
    return () => clearInterval(timer)
  }, [clock])
  const currentIndex = useMemo(() => findCurrentRowIndex(rows, now), [now, rows])

  // 首次打开定位到当前播放位置；之后筛选条件变化时回到顶部查看结果。
  // clock 与 virtualizer 实例在弹窗生命周期内稳定，实际只随 rows 变化执行。
  const positionedRef = useRef(false)
  useEffect(() => {
    if (!positionedRef.current) {
      positionedRef.current = true
      const index = findCurrentRowIndex(rows, clock.now())
      if (index > 0) virtualizer.scrollToIndex(index, { align: 'center' })
      return
    }
    virtualizer.scrollToOffset(0)
  }, [clock, rows, virtualizer])

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pr-9 text-left text-lg leading-7">
          {t('list.title')}
          <span className="text-sm font-normal tracking-normal text-white/65 tabular-nums">
            {filtered
              ? t('list.filteredCount', {
                  shown: formatNumber(rows.length),
                  total: formatNumber(list.rows.length),
                })
              : t('list.totalCount', { total: formatNumber(list.rows.length) })}
          </span>
        </DialogTitle>
      </DialogHeader>
      <div className="flex flex-col gap-2 sm:flex-row sm:[&>div:first-child]:flex-1">
        <DialogSearch
          label={t('list.searchPlaceholder')}
          placeholder={t('list.searchPlaceholder')}
          value={keyword}
          onChange={setKeyword}
        />
        {showSource && (
          <Select value={sourceId} onValueChange={setSourceId}>
            <SelectTrigger
              className="w-full shrink-0 rounded-xl border-white/10 bg-white/8 hover:bg-white/12 sm:w-48"
              aria-label={t('list.sourceFilterLabel')}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent
              container={portalContainer}
              className="player-glass bg-player-popover rounded-xl border-white/12 text-white"
            >
              <SelectItem value={ALL_SOURCES}>{t('list.allSources')}</SelectItem>
              {list.sources.map((source) => (
                <SelectItem key={source.id} value={source.id}>
                  {t('source.withCount', {
                    name: source.name,
                    total: formatNumber(source.count),
                  })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden text-sm">
        {rows.length === 0 ? (
          <p className="text-muted-foreground flex min-h-0 flex-1 items-center justify-center">
            {filtered ? t('list.noMatch') : t('list.noEnabled')}
          </p>
        ) : (
          // 使用项目统一的 ScrollArea；长列表需要看到当前位置，滚动条常驻而不是悬停才出现
          <ScrollArea
            type="auto"
            className="min-h-0 flex-1"
            classNames={{
              // Radix 视口内层默认 display: table，改为 block 才能让虚拟行按视口宽度布局
              viewport:
                'focus-visible:ring-ring focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset [&>div]:!block',
              // 共用组件的默认滑块颜色类未定义（透明），这里显式给出跟随主题的颜色
              thumb: 'bg-white/25',
              scrollBar: 'w-1.5',
            }}
            // 可滚动区域需要能获得焦点，才能用键盘滚动
            viewportProps={{ ref: scrollRef, tabIndex: 0 }}
          >
            <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((virtualRow) => (
                <div
                  key={virtualRow.key}
                  ref={virtualizer.measureElement}
                  data-index={virtualRow.index}
                  className="absolute top-0 left-0 w-full"
                  style={{ transform: `translateY(${virtualRow.start}px)` }}
                >
                  <DanmakuRow
                    row={rows[virtualRow.index]}
                    translation={translate?.(rows[virtualRow.index].originalText)}
                    current={virtualRow.index === currentIndex}
                    showSource={showSource}
                  />
                </div>
              ))}
            </div>
          </ScrollArea>
        )}
      </div>
    </>
  )
}

const rowGridClassName = (showSource: boolean) =>
  // 末列是行内操作位（屏蔽按钮），宽度固定，避免悬停时内容列跳动
  showSource
    ? 'grid-cols-[4rem_minmax(0,1fr)_1.5rem] sm:grid-cols-[4rem_minmax(0,1fr)_8rem_1.5rem]'
    : 'grid-cols-[4rem_minmax(0,1fr)_1.5rem]'

/** 只有顶部、底部弹幕在列表里带角标 */
const hasModeBadge = (mode: DanmakuListRow['mode']): mode is 'top' | 'bottom' =>
  mode === 'top' || mode === 'bottom'

interface DanmakuRowProps {
  row: DanmakuListRow
  /** 弹幕翻译开启且该条已翻译时的译文 */
  translation?: string
  current: boolean
  showSource: boolean
}

const DanmakuRow = memo(({ row, translation, current, showSource }: DanmakuRowProps) => {
  const { t } = useTranslation('danmaku')
  const modeLabel = hasModeBadge(row.mode) ? t(`list.modes.${row.mode}`) : undefined
  const blocked = Boolean(row.blocked)
  // 被屏蔽的行只减弱内容，不减弱整行：当前播放位置的高亮仍要看得清
  const dimmed = blocked && 'opacity-50'
  return (
    <div
      aria-current={current || undefined}
      className={cn(
        'group mr-2 grid items-start gap-2 rounded-xl px-3 py-2 leading-5 hover:bg-white/7',
        rowGridClassName(showSource),
        current && 'bg-white/14 shadow-[inset_0_1px_rgb(255_255_255/10%)] hover:bg-white/16',
      )}
    >
      <span
        className={cn(
          'text-[13px] tabular-nums',
          current ? 'font-semibold text-white' : 'text-white/60',
          dimmed,
        )}
      >
        {formatTime(row.time)}
      </span>
      <span className={cn('flex min-w-0 items-start gap-2 max-sm:flex-wrap', dimmed)}>
        {/* 弹幕颜色点带描边，白色和黑色弹幕在浅色、深色主题下都能辨认 */}
        <span
          aria-hidden
          className="border-foreground/25 mt-[7px] size-1.5 shrink-0 rounded-full border"
          style={{ backgroundColor: row.color }}
        />
        {/* 全局默认禁止选中文本，这里单独放开，方便用鼠标选中复制弹幕内容 */}
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="min-w-0 break-words whitespace-pre-wrap select-text" lang={CONTENT_LANG}>
            {row.text}
          </span>
          {translation && (
            // 译文作为第二行对照显示；尚未翻译或不需要翻译的条目只有原文
            <span
              lang="en"
              className="text-muted-foreground min-w-0 break-words whitespace-pre-wrap select-text"
            >
              {translation}
            </span>
          )}
        </span>
        {modeLabel && (
          <span className="shrink-0 rounded-full bg-white/10 px-1.5 text-xs text-white/75">
            {modeLabel}
          </span>
        )}
        {row.blocked && (
          // 悬停说明命中的是哪条规则或哪个类型，用来排查误伤；解除屏蔽统一在「弹幕屏蔽」里进行
          <span
            className="shrink-0 rounded-full bg-white/10 px-1.5 text-xs text-white/75"
            title={describeBlockHit(row.blocked)}
          >
            {t('list.blocked')}
          </span>
        )}
      </span>
      {showSource && (
        <span
          className={cn(
            'text-muted-foreground truncate max-sm:col-start-2 max-sm:row-start-2 max-sm:text-xs',
            dimmed,
          )}
          title={row.sourceName}
        >
          {row.sourceName}
        </span>
      )}
      {blocked ? (
        <span aria-hidden />
      ) : (
        <button
          type="button"
          title={t('list.block')}
          aria-label={t('list.blockAria', { text: row.text })}
          className="text-muted-foreground hover:bg-foreground/10 hover:text-foreground focus-visible:ring-ring col-end-[-1] row-start-1 flex size-5 items-center justify-center rounded-full opacity-0 group-hover:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:outline-none pointer-coarse:opacity-100"
          onClick={() => blockDanmakuByText(row.originalText, 'list')}
        >
          <span aria-hidden className="icon-[mingcute--forbid-circle-line] size-4" />
        </button>
      )}
    </div>
  )
})
