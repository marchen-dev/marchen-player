import type { FC } from 'react'
import { SOURCE_LANGUAGE } from '@marchen-dev/i18n'
import qqGroupQr from '@renderer/assets/qq-group-qr.jpg'
import { markNewFeatureSeen } from '@renderer/atoms/settings/app'
import { NewBadge } from '@renderer/components/common/NewBadge'
import { Button } from '@renderer/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@renderer/components/ui/popover'
import { toast } from '@renderer/components/ui/toast'
import { useLanguage } from '@renderer/lib/i18n'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { useTranslation } from 'react-i18next'

import { SettingsActionRow } from '../../components'

/** QQ 群号与加群链接：换群时同时替换 assets/qq-group-qr.jpg（从 docs/images/qq-group.jpg 裁出的二维码） */
const QQ_GROUP_NUMBER = '1138332909'
const QQ_GROUP_LINK = 'https://qm.qq.com/q/hrUlHbka2c'

/**
 * 「关于」页反馈分组里的 QQ 交流群入口。
 *
 * QQ 基本只有国内用户使用，只在简体中文界面显示。点「加入」弹出二维码卡片：
 * 手机扫码、复制群号在电脑上搜索，或用加群链接直接打开 QQ（没装 QQ 时是官方加群网页）。
 */
export const CommunityRow: FC = () => {
  const language = useLanguage()
  const { t } = useTranslation(['settings', 'common'])
  if (language !== SOURCE_LANGUAGE) return null

  const copy = async () => {
    captureFeatureUsed('community', 'qq_group_copy')
    try {
      await navigator.clipboard.writeText(QQ_GROUP_NUMBER)
      toast({ title: t('about.feedback.community.copied'), playerKind: 'success' })
    } catch {
      toast({ title: t('common:copyFailed'), variant: 'destructive' })
    }
  }

  return (
    <SettingsActionRow
      label={
        <span className="inline-flex items-center gap-2">
          {t('about.feedback.community.label')}
          <NewBadge feature="qq-group" />
        </span>
      }
      description={t('about.feedback.community.description', { number: QQ_GROUP_NUMBER })}
    >
      <Popover
        onOpenChange={(open) => {
          if (!open) return
          markNewFeatureSeen('qq-group')
          captureFeatureUsed('community', 'qq_group_open')
        }}
      >
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm">
            {t('about.feedback.community.action')}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="flex w-60 flex-col items-center p-4">
          {/* 二维码图片自带白底；深色主题下也保持白底，保证手机能识别 */}
          <img
            src={qqGroupQr}
            alt={t('about.feedback.community.qrAlt')}
            className="size-40 rounded-md bg-white p-1.5"
            draggable={false}
          />
          <p className="text-muted-foreground mt-2 text-xs">{t('about.feedback.community.scan')}</p>

          <div className="mt-3 flex w-full items-center justify-between gap-2">
            <span className="text-sm font-medium tabular-nums select-text">{QQ_GROUP_NUMBER}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs"
              onClick={() => void copy()}
            >
              {t('about.feedback.community.copy')}
            </Button>
          </div>
          <Button variant="outline" size="sm" className="mt-2 w-full" asChild>
            <a
              href={QQ_GROUP_LINK}
              target="_blank"
              rel="noreferrer"
              onClick={() => captureFeatureUsed('community', 'qq_group_link')}
            >
              {t('about.feedback.community.open')}
            </a>
          </Button>
        </PopoverContent>
      </Popover>
    </SettingsActionRow>
  )
}
