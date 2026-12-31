import type { DanmakuBlockRule } from '@renderer/features/player/danmaku/danmaku-block-settings'
import { SOURCE_LANGUAGE } from '@marchen-dev/i18n'
import { usePlayerSettings } from '@renderer/atoms/settings/player'
import { FieldLayout } from '@renderer/components/modules/settings/views/Layout'
import { SettingSwitch } from '@renderer/components/modules/shared/setting/SettingSwitch'
import { Button } from '@renderer/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@renderer/components/ui/dialog'
import { Input } from '@renderer/components/ui/input'
import { ScrollArea } from '@renderer/components/ui/scrollArea'
import {
  addBlockRule,
  createDanmakuBlocker,
  formatBlockRule,
  parseBlockRuleInput,
  removeBlockRule,
} from '@renderer/features/player/danmaku/danmaku-block'
import {
  DANMAKU_BLOCK_MODES,
  MAX_DANMAKU_BLOCK_RULES,
} from '@renderer/features/player/danmaku/danmaku-block-settings'
import { buildDanmakuList } from '@renderer/features/player/danmaku/danmaku-list'
import { formatNumber, useLanguage } from '@renderer/lib/i18n'
import { cn } from '@renderer/lib/utils'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime'
import { usePauseForDialog } from '@renderer/services/player-runtime/context'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { ArrowDownToLine, ArrowRight, ArrowUpToLine, Check, Plus } from 'lucide-react'
import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useDanmakuSourceConfig } from '../../../danmaku-source-context'
import { EntryRow } from '../../../EntryRow'

/** 重复添加时已有标签的强调时长 */
const HIGHLIGHT_DURATION = 1200
const modeIcons = { scroll: ArrowRight, top: ArrowUpToLine, bottom: ArrowDownToLine }

const ruleKey = (rule: DanmakuBlockRule) => `${rule.type}:${rule.pattern}`

/** 「来源与规则」卡片里的入口行：显示规则数量，点击后弹窗管理全局屏蔽规则 */
export const DanmakuBlock = memo(() => {
  const [{ danmakuBlock }] = usePlayerSettings()
  const [open, setOpen] = useState(false)
  const ruleCount = danmakuBlock.rules.length
  const { t } = useTranslation('danmaku')

  return (
    <>
      <EntryRow
        label={t('block.title')}
        summary={ruleCount === 0 ? t('block.addRule') : t('block.ruleCount', { count: ruleCount })}
        onClick={() => setOpen(true)}
      />
      <DanmakuBlockDialog open={open} onOpenChange={setOpen} />
    </>
  )
})

interface DanmakuBlockDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** 与弹幕列表弹窗相同：渲染在设置侧栏内部并挂到播放器 portal 容器，保证全屏可见 */
const DanmakuBlockDialog = ({ open, onOpenChange }: DanmakuBlockDialogProps) => {
  usePauseForDialog(open)
  const portalContainer = usePlayerPortalContainer()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        container={portalContainer}
        className="flex max-h-[88dvh] w-[94vw] flex-col gap-5 overflow-y-auto p-4 sm:max-w-[560px] sm:p-6"
        aria-describedby={undefined}
      >
        {/* 内容仅在弹窗打开时挂载，关闭期间不做已屏蔽条数的统计 */}
        <DanmakuBlockBody />
      </DialogContent>
    </Dialog>
  )
}

const DanmakuBlockBody = () => {
  const { t } = useTranslation('danmaku')
  const language = useLanguage()
  const { danmaku } = useDanmakuSourceConfig()
  const [{ danmakuBlock }, setPlayerSetting] = usePlayerSettings()
  const [input, setInput] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [highlightKey, setHighlightKey] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { enabled, modes, rules } = danmakuBlock

  // 口径与「弹幕列表」的总条数一致：已勾选来源、应用偏移后实际在用的弹幕
  const blockedCount = useMemo(
    () =>
      enabled
        ? buildDanmakuList(danmaku, {
            simplified: false,
            blocker: createDanmakuBlocker(danmakuBlock),
          }).blockedCount
        : 0,
    [danmaku, danmakuBlock, enabled],
  )

  // 打开时记录一次当前的已屏蔽条数，用于观察屏蔽的实际作用范围
  const openCountRef = useRef(blockedCount)
  useEffect(() => {
    captureFeatureUsed('danmaku_block', 'open', openCountRef.current)
  }, [])

  useEffect(() => {
    if (!highlightKey) return
    const timer = setTimeout(setHighlightKey, HIGHLIGHT_DURATION, null)
    return () => clearTimeout(timer)
  }, [highlightKey])

  const updateBlock = (updater: (current: typeof danmakuBlock) => typeof danmakuBlock) =>
    setPlayerSetting((previous) => ({ ...previous, danmakuBlock: updater(previous.danmakuBlock) }))

  const submit = () => {
    const parsed = parseBlockRuleInput(input)
    if (!parsed.ok) {
      // 空内容静默忽略；其余错误保留输入，方便直接修改
      setError(parsed.reason === 'empty' ? null : parsed.message)
      return
    }
    const result = addBlockRule(danmakuBlock, parsed.rule)
    if (result.status === 'limit') {
      setError(t('block.limitInline', { max: MAX_DANMAKU_BLOCK_RULES }))
      return
    }
    if (result.status === 'exists') {
      setHighlightKey(ruleKey(parsed.rule))
    } else {
      updateBlock((current) => {
        const next = addBlockRule(current, parsed.rule)
        return next.status === 'added' ? next.settings : current
      })
      captureFeatureUsed(
        'danmaku_block',
        parsed.rule.type === 'regex' ? 'add_regex' : 'add_keyword',
        'dialog',
      )
    }
    setInput('')
    setError(null)
    // 点「添加」按钮提交时焦点会离开输入框，拉回来以便连续录入
    inputRef.current?.focus()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pr-9 text-left text-lg leading-7">
          {t('block.title')}
          {enabled && (
            <span className="text-sm font-normal tracking-normal text-white/65 tabular-nums">
              {t('block.blockedCount', { total: formatNumber(blockedCount) })}
            </span>
          )}
        </DialogTitle>
      </DialogHeader>
      <FieldLayout
        title={<span id="danmaku-block-enabled">{t('block.enable')}</span>}
        className="text-sm"
      >
        <SettingSwitch
          aria-labelledby="danmaku-block-enabled"
          playerMaterial
          value={enabled}
          onCheckedChange={(value) => {
            captureFeatureUsed('danmaku_block', value ? 'enable' : 'disable')
            updateBlock((current) => ({ ...current, enabled: value }))
          }}
        />
      </FieldLayout>
      {/* 总开关关闭时只减弱外观，不禁用：规则仍然保留并且可以编辑 */}
      <div className={cn('flex flex-col gap-4 transition-opacity', !enabled && 'opacity-50')}>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-medium">{t('block.modesTitle')}</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {DANMAKU_BLOCK_MODES.map((mode) => {
              const Icon = modes[mode] ? Check : modeIcons[mode]
              return (
                <button
                  type="button"
                  key={mode}
                  aria-pressed={modes[mode]}
                  className="flex h-8 items-center gap-1.5 rounded-full border border-white/10 bg-white/6 px-3 text-white/80 transition-colors hover:bg-white/12 aria-pressed:bg-white/20 aria-pressed:text-white"
                  onClick={() => {
                    const value = !modes[mode]
                    captureFeatureUsed(
                      'danmaku_block',
                      value ? 'mode_enable' : 'mode_disable',
                      mode,
                    )
                    updateBlock((current) => ({
                      ...current,
                      modes: { ...current.modes, [mode]: value },
                    }))
                  }}
                >
                  <Icon className="size-3.5" aria-hidden />
                  {t(`block.modes.${mode}`)}
                </button>
              )
            })}
          </div>
        </div>
        <form
          className="space-y-2"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
        >
          <label className="text-sm font-medium" htmlFor="danmaku-block-input">
            {t('block.inputLabel')}
          </label>
          <div className="flex gap-2">
            <Input
              ref={inputRef}
              id="danmaku-block-input"
              value={input}
              placeholder={t('block.inputPlaceholder')}
              aria-label={t('block.inputLabel')}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'danmaku-block-error' : undefined}
              className="min-w-0 flex-1"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setInput(event.target.value)
                setError(null)
              }}
            />
            {/* 中性填充：强调色只留给开关和选中态，避免面板上出现大块亮蓝 */}
            <Button
              type="submit"
              variant="secondary"
              className="shrink-0 gap-1.5 rounded-full bg-white/12 px-4 text-white hover:bg-white/20"
            >
              <Plus className="size-4" aria-hidden />
              {t('block.add')}
            </Button>
          </div>
          {error && (
            <p id="danmaku-block-error" role="alert" className="text-destructive text-xs">
              {error}
            </p>
          )}
          {/* 非中文界面的用户多半开着弹幕翻译：提醒规则是按弹幕原文匹配的，照着译文写不会生效 */}
          {language !== SOURCE_LANGUAGE && (
            <p className="text-muted-foreground text-xs">{t('block.originalTextHint')}</p>
          )}
        </form>
        {rules.length === 0 ? (
          <p className="text-muted-foreground rounded-xl bg-white/5 px-4 py-5 text-center text-sm">
            {t('block.empty')}
          </p>
        ) : (
          <ScrollArea
            type="auto"
            className="min-w-0"
            // 高度上限必须加在视口上：Radix 视口是实际的滚动元素，加在根节点只会裁掉内容
            classNames={{
              viewport: 'max-h-56 [&>div]:!block [&>div]:w-full',
              scrollBar: 'w-1.5',
              thumb: 'bg-white/25',
            }}
          >
            <ul className="flex flex-wrap gap-2 px-0.5 py-1 pr-2" aria-label={t('block.listLabel')}>
              {rules.map((rule) => (
                <RuleChip
                  key={ruleKey(rule)}
                  rule={rule}
                  highlighted={highlightKey === ruleKey(rule)}
                  onRemove={() => {
                    captureFeatureUsed('danmaku_block', 'remove_rule')
                    updateBlock((current) => removeBlockRule(current, rule))
                  }}
                />
              ))}
            </ul>
          </ScrollArea>
        )}
      </div>
    </>
  )
}

interface RuleChipProps {
  rule: DanmakuBlockRule
  highlighted: boolean
  onRemove: () => void
}

const RuleChip = ({ rule, highlighted, onRemove }: RuleChipProps) => {
  const ref = useRef<HTMLLIElement>(null)
  const text = formatBlockRule(rule)
  const { t } = useTranslation('danmaku')

  // 重复添加时把已有标签滚入视野，配合描边提示「这条已经有了」
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [highlighted])

  return (
    <li
      ref={ref}
      className={cn(
        'flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-white/8 bg-white/9 py-1 pr-1 pl-3 text-sm transition-shadow',
        highlighted && 'ring-primary ring-2',
      )}
    >
      {/* 正则用等宽字体并带斜杠，与关键词区分 */}
      <span className={cn('min-w-0 truncate', rule.type === 'regex' && 'font-mono')} title={text}>
        {text}
      </span>
      <button
        type="button"
        aria-label={t('block.removeRule', { rule: text })}
        className="flex size-6 shrink-0 items-center justify-center rounded-full text-white/65 hover:bg-white/12 hover:text-white focus-visible:ring-2"
        onClick={onRemove}
      >
        <span aria-hidden className="icon-[mingcute--close-line] size-3.5" />
      </button>
    </li>
  )
}
