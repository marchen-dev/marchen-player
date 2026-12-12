import type { MouseEvent, ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@renderer/components/ui/Tooltip'
import { cn } from '@renderer/lib/utils'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime'

/**
 * 截图卡片与预览弹窗的按钮。
 * - 卡片：悬停层整体磨砂压暗，上面的角钮与圆形图标按钮只用半透明白底，不再单独做背景模糊；
 * - 弹窗底栏：浅白半透明，与控制栏按钮同一种语言。
 *
 * 按钮不获取焦点：截图后按空格、方向键仍然作用于播放器，而不是触发卡片按钮。
 */
const keepFocus = (event: MouseEvent) => event.preventDefault()

/** 卡片磨砂层上的半透明白：底下已经压暗，不需要再模糊 */
const ON_FROST = 'bg-white/16 text-white hover:bg-white/26'

/** 弹窗底栏按钮：底栏已是深色毛玻璃，按钮用浅白半透明，与控制栏按钮一致（再叠深色会成两块黑砖） */
const ON_TOOLBAR = 'bg-white/10 text-white/90 hover:bg-white/16 hover:text-white'

/** 角上的小圆钮，只有图标，悬停显示提示 */
export const CornerButton = ({
  label,
  icon,
  onClick,
  className,
}: {
  label: string
  icon: string
  onClick: () => void
  className?: string
}) => {
  const container = usePlayerPortalContainer()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          tabIndex={-1}
          aria-label={label}
          className={cn(
            'inline-flex size-7 items-center justify-center rounded-full transition-colors',
            ON_FROST,
            className,
          )}
          onMouseDown={keepFocus}
          onClick={(event) => {
            event.stopPropagation()
            onClick()
          }}
        >
          <i className={cn(icon, 'text-sm')} aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent
        container={container}
        side="top"
        sideOffset={6}
        className="bg-player-popover player-glass border border-white/11 text-white shadow-lg"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

/** 动作按钮（复制、保存），图标在前。done 时内容换成 ✓，表示操作已完成 */
export const ActionButton = ({
  children,
  icon,
  done,
  disabled,
  onClick,
  className,
}: {
  children: ReactNode
  icon: string
  done?: boolean
  disabled?: boolean
  onClick: () => void
  className?: string
}) => (
  <button
    type="button"
    tabIndex={-1}
    disabled={disabled}
    className={cn(
      'inline-flex h-8 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors',
      'disabled:pointer-events-none disabled:opacity-50',
      ON_TOOLBAR,
      className,
    )}
    onMouseDown={keepFocus}
    onClick={(event) => {
      event.stopPropagation()
      if (!done) onClick()
    }}
  >
    {done ? (
      <i className="icon-[mingcute--check-line] text-base" aria-hidden />
    ) : (
      <>
        <i className={cn(icon, 'text-base')} aria-hidden />
        {children}
      </>
    )}
  </button>
)

/**
 * 卡片中间的圆形图标按钮，文字在下方（复制、保存）。done 时图标换成 ✓。
 * 点击区域包含圆和文字。
 */
export const TileButton = ({
  children,
  icon,
  done,
  disabled,
  onClick,
}: {
  children: ReactNode
  icon: string
  done?: boolean
  disabled?: boolean
  onClick: () => void
}) => (
  <button
    type="button"
    tabIndex={-1}
    disabled={disabled}
    className="group/tile flex flex-col items-center gap-1.5 disabled:pointer-events-none disabled:opacity-50"
    onMouseDown={keepFocus}
    onClick={(event) => {
      event.stopPropagation()
      if (!done) onClick()
    }}
  >
    <span
      className={cn(
        'flex size-[42px] items-center justify-center rounded-full transition duration-150',
        'bg-white/18 text-white group-hover/tile:bg-white/28 group-active/tile:scale-95',
      )}
    >
      <i
        className={cn(done ? 'icon-[mingcute--check-line]' : icon, 'text-lg')}
        aria-hidden
      />
    </span>
    <span className="text-xs font-medium text-white/90">{children}</span>
  </button>
)
