import type {
  ScreenshotCardDuration,
  ScreenshotSettings as Settings,
} from '@renderer/services/player-runtime/screenshot/settings'
import { usePlayerSettings } from '@renderer/atoms/settings/player'
import { NewBadge } from '@renderer/components/common/NewBadge'
import { FieldLayout } from '@renderer/components/modules/settings/views/Layout'
import { SettingSelect } from '@renderer/components/modules/shared/setting/SettingSelect'
import { usePlayerPortalContainer } from '@renderer/services/player-runtime'
import { SCREENSHOT_CARD_DURATIONS } from '@renderer/services/player-runtime/screenshot/settings'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useTranslation } from 'react-i18next'
import { PanelCard, PanelRow, PanelSection } from './panel-layout'
import { PanelSwitchRow } from './PanelSwitchRow'

type ScreenshotFlag = 'danmaku' | 'subtitle' | 'cropLetterbox' | 'autoCopy'

/** 截图开关在列表中的顺序；前三项是预览弹窗开关的默认值 */
const FLAGS: readonly ScreenshotFlag[] = ['danmaku', 'subtitle', 'cropLetterbox', 'autoCopy']

/**
 * 播放器设置里的「截图」分组：每次截图的默认合成选项与卡片行为。
 * 预览弹窗里的开关只影响当次截图，不会改动这里的偏好。
 */
export const ScreenshotSettings = () => {
  const { t } = useTranslation('player')
  const portalContainer = usePlayerPortalContainer()
  const [settings, setSettings] = usePlayerSettings()
  const { screenshot } = settings
  const update = (patch: Partial<Settings>) =>
    setSettings((current) => ({ ...current, screenshot: { ...current.screenshot, ...patch } }))

  return (
    <PanelSection
      title={
        <>
          {t('settingsPanel.screenshot.title')}
          <NewBadge feature="screenshot" playerMaterial />
        </>
      }
    >
      <PanelCard>
        {FLAGS.map((flag) => (
          <PanelSwitchRow
            key={flag}
            label={t(`settingsPanel.screenshot.${flag}`)}
            checked={screenshot[flag]}
            onCheckedChange={(checked) => {
              captureFeatureUsed('screenshot_setting', flag, checked)
              update({ [flag]: checked })
            }}
          />
        ))}
        <PanelRow>
          <FieldLayout title={t('settingsPanel.screenshot.cardDuration')}>
            <SettingSelect
              playerMaterial
              container={portalContainer}
              ariaLabel={t('settingsPanel.screenshot.cardDuration')}
              groups={SCREENSHOT_CARD_DURATIONS.map((value) => ({
                value: String(value),
                label:
                  value === 'never'
                    ? t('settingsPanel.screenshot.never')
                    : t('settingsPanel.screenshot.seconds', { count: value }),
              }))}
              value={String(screenshot.cardDuration)}
              onValueChange={(raw) => {
                const value = SCREENSHOT_CARD_DURATIONS.find((option) => String(option) === raw)
                if (value === undefined) return
                captureFeatureUsed('screenshot_setting', 'card_duration', value)
                update({ cardDuration: value as ScreenshotCardDuration })
              }}
            />
          </FieldLayout>
        </PanelRow>
      </PanelCard>
    </PanelSection>
  )
}
