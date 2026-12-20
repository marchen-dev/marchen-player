import type { ReactNode } from 'react'
import { Switch } from '@renderer/components/ui/switch'

/** 播放侧栏卡片里的开关行 */
export const PanelSwitchRow = ({
  label,
  checked,
  onCheckedChange,
  badge,
  description,
}: {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  /** 标题旁的新功能标记 */
  badge?: ReactNode
  /** 标题下方的补充说明，例如两个开关互斥时的提示 */
  description?: string
}) => (
  <label className="flex min-h-12 items-center justify-between gap-4 text-sm">
    <span className="min-w-0">
      <span className="flex items-center gap-1.5">
        {label}
        {badge}
      </span>
      {description && (
        <span className="mt-0.5 block text-xs font-normal text-[var(--player-settings-muted)]">
          {description}
        </span>
      )}
    </span>
    <Switch
      checked={checked}
      aria-label={label}
      className="bg-white/18 focus-visible:ring-[var(--player-settings-focus)] focus-visible:ring-offset-0 data-[state=checked]:bg-[var(--player-settings-accent)] data-[state=unchecked]:bg-white/18"
      thumbClassName="bg-white"
      onCheckedChange={onCheckedChange}
    />
  </label>
)
