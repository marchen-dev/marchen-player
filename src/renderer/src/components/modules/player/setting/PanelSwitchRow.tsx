import { Switch } from '@renderer/components/ui/switch'

/** 播放侧栏卡片里的开关行 */
export const PanelSwitchRow = ({
  label,
  checked,
  onCheckedChange,
}: {
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) => (
  <label className="flex min-h-12 items-center justify-between gap-4 text-sm">
    <span>{label}</span>
    <Switch
      checked={checked}
      aria-label={label}
      className="bg-white/18 focus-visible:ring-[var(--player-settings-focus)] focus-visible:ring-offset-0 data-[state=checked]:bg-[var(--player-settings-accent)] data-[state=unchecked]:bg-white/18"
      thumbClassName="bg-white"
      onCheckedChange={onCheckedChange}
    />
  </label>
)
