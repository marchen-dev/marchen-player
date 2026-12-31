import { SettingSwitch } from '@renderer/components/modules/shared/setting/SettingSwitch'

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
    <SettingSwitch
      playerMaterial
      value={checked}
      aria-label={label}
      onCheckedChange={onCheckedChange}
    />
  </label>
)
