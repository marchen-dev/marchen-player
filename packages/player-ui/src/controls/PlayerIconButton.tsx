import type { ButtonHTMLAttributes } from 'react'
import { cn } from '../lib/cn'
import { Tooltip, TooltipContent, TooltipTrigger } from '../Tooltip'

export interface PlayerIconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  portalContainer?: HTMLElement | null
  label: string
  icon?: string
  active?: boolean
  compact?: boolean
}

export const PlayerIconButton = ({
  portalContainer,
  label,
  icon,
  children,
  active,
  compact,
  className,
  onMouseDown,
  ...props
}: PlayerIconButtonProps) => {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={label}
          aria-pressed={active}
          className={cn(
            'no-drag-region inline-flex shrink-0 items-center justify-center rounded-lg text-[var(--player-fg-muted)]',
            'transition-colors hover:bg-white/10 hover:text-[var(--player-fg)]',
            'focus-visible:ring-2 focus-visible:ring-[var(--player-focus)] focus-visible:outline-none',
            'disabled:pointer-events-none disabled:opacity-35',
            compact ? 'size-9' : 'size-11',
            active && 'bg-white/12 text-[var(--player-fg)]',
            className,
          )}
          {...props}
          onMouseDown={(event) => {
            onMouseDown?.(event)
            if (event.button !== 0 || event.defaultPrevented) return
            // 鼠标点击不留按钮焦点，避免后续 Space 把旧焦点显示成键盘蓝框。
            // Tab/Enter 等键盘路径仍使用原生焦点和 focus-visible 样式。
            event.preventDefault()
            if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
          }}
        >
          {children ?? <i className={cn(icon, 'text-xl')} aria-hidden />}
        </button>
      </TooltipTrigger>
      <TooltipContent
        container={portalContainer}
        side="top"
        sideOffset={8}
        className="bg-player-tooltip player-glass rounded-lg border border-white/12 font-medium text-white shadow-lg"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
