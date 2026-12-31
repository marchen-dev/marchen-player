import type { FC } from 'react'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@renderer/components/ui/select'
import { cn } from '@renderer/lib/utils'
import { ChevronsUpDown } from 'lucide-react'

export interface SelectOption {
  label: string
  value: string
  default?: boolean
  disabled?: boolean
}

interface SettingSelectProps {
  triggerClassName?: string
  selectedLabel?: string
  contentClassName?: string
  align?: 'start' | 'center' | 'end'
  ariaLabel?: string
  placeholder?: string
  groups: SelectOption[]
  value: string
  onValueChange: (value: string) => void
  container?: Element | DocumentFragment | null
  playerMaterial?: boolean
  disabled?: boolean
}

export const SettingSelect: FC<SettingSelectProps> = (props) => {
  const {
    placeholder,
    groups,
    value,
    onValueChange,
    container,
    playerMaterial,
    ariaLabel,
    disabled,
  } = props

  return (
    <Select value={value} onValueChange={onValueChange} disabled={disabled}>
      <SelectTrigger
        aria-label={ariaLabel}
        indicator={
          playerMaterial ? (
            <ChevronsUpDown
              aria-hidden
              className="size-4 shrink-0 text-white/90"
              strokeWidth={2.25}
            />
          ) : undefined
        }
        className={cn(
          'h-9 w-auto gap-2',
          // 播放器内随内容收窄，长音轨名截断，双箭头始终可见。
          playerMaterial
            ? [
                'max-w-[65%] min-w-0 cursor-pointer rounded-full border-white/12 bg-white/10 py-0 pr-2.5 pl-3.5 text-white [&>span]:truncate',
                'shadow-[inset_0_1px_0_rgb(255_255_255/12%),0_1px_3px_rgb(0_0_0/8%)] transition-[background-color,scale] duration-150',
                'focus-visible:bg-white/16 focus-visible:ring-[var(--player-settings-focus)] focus-visible:ring-offset-0 enabled:hover:bg-white/16 data-[state=open]:bg-white/20 motion-safe:enabled:active:scale-[0.97]',
              ]
            : 'max-w-[260px] min-w-[150px] shrink-0',
          props.triggerClassName,
        )}
      >
        <SelectValue placeholder={placeholder}>{props.selectedLabel}</SelectValue>
      </SelectTrigger>
      <SelectContent
        container={container}
        align={props.align ?? (playerMaterial ? 'end' : undefined)}
        className={cn(
          playerMaterial && 'bg-player-popover player-glass rounded-xl border-white/12 text-white',
          props.contentClassName,
        )}
      >
        <SelectGroup>
          {groups.map((group) => (
            <SelectItem
              key={group.value}
              value={group.value}
              disabled={group.disabled}
              className={cn(
                playerMaterial &&
                  'rounded-lg focus:bg-white/14 focus:text-white data-[state=checked]:font-medium',
              )}
            >
              {group.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
