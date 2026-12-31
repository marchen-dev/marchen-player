import type { FC } from 'react'
import { switchProgress, usePointerSlide } from '@marchen-dev/player-ui'
import { Switch } from '@renderer/components/ui/switch'

interface SettingSwitchProps {
  onCheckedChange: (value: boolean) => void
  value: boolean
  playerMaterial?: boolean
  /** 当前不适用时置灰，开关保持原来的值 */
  disabled?: boolean
  id?: string
  'aria-label'?: string
  'aria-labelledby'?: string
  'aria-describedby'?: string
}

export const SettingSwitch: FC<SettingSwitchProps> = (props) => {
  const { onCheckedChange, value, playerMaterial, ...switchProps } = props
  const slide = usePointerSlide((button) => {
    const thumb = button.querySelector<HTMLElement>('.player-switch-thumb')
    if (!thumb) return
    const travel = button.clientWidth - thumb.offsetWidth
    if (travel <= 0) return
    let progress = Number(value)
    return {
      preview(dx) {
        progress = switchProgress(value, dx, travel)
        button.style.setProperty('--switch-progress', String(progress))
        button.style.setProperty('--switch-offset', `${progress * travel}px`)
        button.dataset.sliding = ''
      },
      finish(commit) {
        delete button.dataset.sliding
        button.style.removeProperty('--switch-progress')
        button.style.removeProperty('--switch-offset')
        const checked = progress >= 0.5
        if (commit && checked !== value && !button.disabled) onCheckedChange(checked)
      },
    }
  })
  return (
    <Switch
      {...(playerMaterial ? slide : {})}
      onCheckedChange={onCheckedChange}
      checked={value}
      className={
        playerMaterial
          ? 'player-switch group/switch touch-pan-y shadow-[inset_0_1px_2px_rgb(0_0_0/12%),inset_0_0_0_1px_rgb(255_255_255/10%)] duration-150 focus-visible:ring-[var(--player-settings-focus)] focus-visible:ring-offset-0 data-[state=checked]:bg-[var(--player-settings-accent)] data-[state=unchecked]:bg-white/18 motion-reduce:transition-none'
          : undefined
      }
      thumbClassName={
        playerMaterial
          ? 'player-switch-thumb shadow-[0_1px_3px_rgb(0_0_0/24%)] duration-150 ease-out data-[state=unchecked]:origin-left data-[state=checked]:origin-right motion-safe:group-active/switch:scale-x-115 motion-reduce:transition-none'
          : undefined
      }
      {...switchProps}
    />
  )
}
