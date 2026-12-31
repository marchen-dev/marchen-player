import type { EnginePreference } from '@renderer/services/player-runtime/engine-policy'
import { playerEngineStateAtom } from '@renderer/atoms/player-engine'
import { useAppSettingsValue } from '@renderer/atoms/settings/app'
import { usePlayerSettings } from '@renderer/atoms/settings/player'
import { getCompatSupport } from '@renderer/services/player-runtime/compat-support'
import { useAtomValue } from 'jotai'
import { useTranslation } from 'react-i18next'
import { SettingSelect } from './SettingSelect'

// 选项名在渲染时按 value 取 `playerEngine.options.<value>`，不放在模块顶层的常量里
const options = ['auto', 'native', 'compat'] as const

/**
 * 播放内核设置的数据与状态文案。应用设置（标准设置行）与播放器面板（毛玻璃纵向排版）
 * 外观不同，但选项、切换逻辑和状态文案只保留这一份。
 */
export const usePlayerEngineSetting = () => {
  const [settings, setSettings] = usePlayerSettings()
  const { developerMode } = useAppSettingsValue()
  const engine = useAtomValue(playerEngineStateAtom)
  const support = getCompatSupport()
  const { t } = useTranslation('settings')
  const disableCompat = !support.supported || engine?.formatUnsupported === true
  const selected = engine?.pending ?? engine?.preference ?? settings.enginePreference ?? 'auto'
  const change = (value: string) => {
    const preference = value as EnginePreference
    if (preference === 'compat' && disableCompat) return
    if (engine) void engine.selectPreference(preference)
    else setSettings((previous) => ({ ...previous, enginePreference: preference }))
  }
  const statusText = engine?.switching
    ? engine.pending
      ? t('playerEngine.status.switching')
      : t('playerEngine.status.preparing')
    : engine?.actual
      ? t('playerEngine.status.current', {
          engine: t(`playerEngine.options.${engine.actual === 'native' ? 'native' : 'compat'}`),
        })
      : t('playerEngine.status.pending')

  return {
    label: t('playerEngine.label'),
    groups: options.map((value) => ({
      value,
      label: t(`playerEngine.options.${value}`),
      disabled: value === 'compat' && disableCompat,
    })),
    value: !support.supported && selected === 'compat' ? 'auto' : selected,
    change,
    statusText,
    showPanelStatus:
      developerMode ||
      !!(engine?.switching && engine.pending) ||
      !!(engine?.actual && !engine.switching && selected !== 'auto' && selected !== engine.actual),
    panelLabel:
      !developerMode && selected === 'auto' && engine?.actual && !engine.switching && !engine.error
        ? t(`playerEngine.automatic.${engine.actual}`)
        : undefined,
    unsupportedReason: engine?.formatUnsupported
      ? t('playerEngine.formatUnsupported')
      : support.reason,
    error: engine?.switchError ?? engine?.error,
  }
}

/** 应用设置中「播放内核」行的说明：状态文案 + 不支持原因 + 错误，与其他设置行的说明同样排在标题下方 */
export const PlayerEngineDescription = ({
  state,
}: {
  state: ReturnType<typeof usePlayerEngineSetting>
}) => (
  <>
    <span role="status">{state.statusText}</span>
    {state.unsupportedReason && <span className="block">{state.unsupportedReason}</span>}
    {state.error && <span className="block text-amber-500">{state.error}</span>}
  </>
)

/** 应用设置中「播放内核」行右侧的下拉框 */
export const PlayerEngineSelect = ({
  state,
  ariaLabel,
}: {
  state: ReturnType<typeof usePlayerEngineSetting>
  ariaLabel?: string
}) => (
  <SettingSelect
    ariaLabel={ariaLabel}
    groups={state.groups}
    value={state.value}
    onValueChange={state.change}
  />
)

/** 播放器设置面板中的纵向排版，沿用毛玻璃材质 */
export const PlayerEngineSetting = ({
  container,
  playerMaterial = false,
}: {
  container?: Element | DocumentFragment | null
  playerMaterial?: boolean
}) => {
  const state = usePlayerEngineSetting()
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <span className="text-sm">{state.label}</span>
        <SettingSelect
          groups={state.groups}
          value={state.value}
          onValueChange={state.change}
          container={container}
          playerMaterial={playerMaterial}
          selectedLabel={state.panelLabel}
          ariaLabel={state.label}
          triggerClassName={
            playerMaterial
              ? undefined
              : 'w-[150px] min-w-0 shrink [&>span]:truncate [&>svg]:shrink-0'
          }
        />
      </div>
      {state.showPanelStatus && (
        <p className="text-xs opacity-70" role="status">
          {state.statusText}
        </p>
      )}
      {state.unsupportedReason && <p className="text-xs opacity-70">{state.unsupportedReason}</p>}
      {state.error && <p className="text-xs text-amber-500">{state.error}</p>}
    </div>
  )
}
