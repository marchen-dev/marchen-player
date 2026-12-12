import type { ScreenshotCardState } from '@renderer/services/player-runtime/screenshot'
import type { RefObject } from 'react'
import { playerSettingAtom } from '@renderer/atoms/settings/player'
import { jotaiStore } from '@renderer/atoms/store'
import { cn } from '@renderer/lib/utils'
import {
  ScreenshotCardTimer,
  screenshotSession,
  useScreenshotCard,
} from '@renderer/services/player-runtime/screenshot'
import { screenshotCardBottom } from '@renderer/services/player-runtime/screenshot/card-placement'
import { captureFeatureUsed } from '@renderer/services/telemetry/features'
import { AnimatePresence, m, useReducedMotion } from 'framer-motion'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CornerButton, TileButton } from './buttons'
import { ScreenshotPreviewDialog } from './ScreenshotPreviewDialog'
import { useActionFlash } from './use-action-flash'

interface ScreenshotCardProps {
  /** 播放区域，卡片的定位与避让以它为准 */
  containerRef: RefObject<HTMLElement | null>
  /** 浮动控制栏的视口矩形，用来避开它 */
  controllerRect: DOMRect | null
}

/**
 * 截图后显示在左下角的预览卡片，外观参照 CleanShot X 的快速访问浮层。
 * 同一时间只有一张，新截图直接替换。平时只有缩略图与状态标记；
 * 悬停时整张卡片磨砂，出现关闭、调整与「复制」「保存」。合成开关在预览弹窗里。
 */
export const ScreenshotCard = ({ containerRef, controllerRect }: ScreenshotCardProps) => {
  const state = useScreenshotCard()
  // 以截图 id 作为 key：换一张截图就是一张新卡片，计时与悬停状态重新开始；
  // 旧卡片先滑出，新卡片再滑入，替换时不会两张叠在一起
  return (
    <AnimatePresence mode="wait">
      {/* 缩略图就绪才出现，滑入时就带着画面；合成失败由提示告知，不显示空卡片 */}
      {state?.previewUrl && (
        <ScreenshotCardView
          key={state.id}
          state={state}
          containerRef={containerRef}
          controllerRect={controllerRect}
        />
      )}
    </AnimatePresence>
  )
}

const ScreenshotCardView = ({
  state,
  containerRef,
  controllerRect,
}: ScreenshotCardProps & { state: ScreenshotCardState }) => {
  const { t } = useTranslation('player')
  const cardRef = useRef<HTMLDivElement | null>(null)
  const timerRef = useRef<ScreenshotCardTimer | null>(null)
  const [hovered, setHovered] = useState(false)
  const [bottom, setBottom] = useState<number | null>(null)
  const reduceMotion = useReducedMotion()
  // 从左侧滑入、向左滑出；减少动态效果时只做淡入淡出
  const hidden = reduceMotion ? { opacity: 0 } : { opacity: 0, x: -24, scale: 0.96 }

  // 停留时间取截图那一刻的偏好；设置里改动只影响之后的截图
  useEffect(() => {
    const { cardDuration } = jotaiStore.get(playerSettingAtom).screenshot
    const timer = new ScreenshotCardTimer(
      cardDuration === 'never' ? null : cardDuration * 1000,
      () => screenshotSession.close(),
    )
    timerRef.current = timer
    return () => timer.dispose()
  }, [])

  // 预览弹窗打开期间卡片不消失
  useEffect(() => {
    if (state.previewOpen) timerRef.current?.hold('preview')
    else timerRef.current?.release('preview')
  }, [state.previewOpen])

  useEffect(() => {
    const container = containerRef.current
    const card = cardRef.current
    if (!container || !card) return
    setBottom(
      screenshotCardBottom(
        container.getBoundingClientRect(),
        { width: card.offsetWidth, height: card.offsetHeight },
        controllerRect,
      ),
    )
  }, [containerRef, controllerRect, state.previewUrl])

  const openPreview = () => {
    if (state.status !== 'ready') return
    captureFeatureUsed('screenshot', 'preview')
    screenshotSession.setPreviewOpen(true)
  }

  // 复制、保存成功都只闪 ✓，卡片不关闭
  const [copied, copy] = useActionFlash(() => screenshotSession.copy('manual'))
  // 保存对话框打开期间卡片不消失
  const [saved, save] = useActionFlash(async () => {
    timerRef.current?.hold('dialog')
    try {
      return await screenshotSession.save()
    } finally {
      timerRef.current?.release('dialog')
    }
  })

  const badge = state.copied ? t('screenshot.copied') : null

  return (
    <>
      <m.div
        ref={cardRef}
        data-player-screenshot-card
        role="group"
        aria-label={t('screenshot.card')}
        className={cn(
          'pointer-events-auto absolute left-4 z-[45] w-[280px] overflow-hidden rounded-2xl',
          'border border-white/20 bg-black shadow-[0_12px_32px_rgb(0_0_0/45%)]',
        )}
        style={{ bottom: bottom ?? 16 }}
        initial={hidden}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={hidden}
        transition={{ type: 'spring', stiffness: 420, damping: 34, mass: 0.8 }}
        onPointerEnter={() => {
          setHovered(true)
          timerRef.current?.hold('hover')
        }}
        onPointerLeave={() => {
          setHovered(false)
          timerRef.current?.release('hover')
        }}
        // 点击卡片空白处打开预览，且不能落到画面上触发播放 / 暂停或全屏
        onClick={(event) => {
          event.stopPropagation()
          openPreview()
        }}
        onDoubleClick={(event) => event.stopPropagation()}
      >
        {state.previewUrl ? (
          <img
            src={state.previewUrl}
            alt=""
            draggable={false}
            className="block max-h-[280px] w-full object-contain"
          />
        ) : (
          <div className="flex aspect-video items-center justify-center text-white/60">
            {state.status !== 'failed' && (
              <i
                className="icon-[mingcute--loading-line] animate-spin text-xl"
                aria-label={t('screenshot.processing')}
              />
            )}
          </div>
        )}

        <AnimatePresence>
          {badge && !hovered && (
            <m.span
              role="status"
              className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white backdrop-blur-md"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <i className="icon-[mingcute--check-line]" aria-hidden />
              {badge}
            </m.span>
          )}
        </AnimatePresence>

        {/*
          悬停层：整张卡片磨砂压暗（参照 CleanShot），中间两个圆形图标按钮、文字在下方。
          磨砂只做在这一层自己身上，淡入淡出也只改它自己的透明度；里面的按钮都不再单独做
          backdrop-filter——祖先 opacity < 1 会成为背景模糊的取样边界，淡入结束瞬间模糊来源突变，
          表现为闪一下。
        */}
        <div
          aria-hidden={!hovered}
          className={cn(
            'absolute inset-0 bg-black/40 backdrop-blur-md transition-opacity duration-150',
            hovered ? 'opacity-100' : 'pointer-events-none opacity-0',
          )}
        >
          <div className="absolute inset-0 flex items-center justify-center gap-6">
            <TileButton
              icon="icon-[mingcute--copy-2-line]"
              done={copied}
              disabled={state.status === 'failed'}
              onClick={copy}
            >
              {t('screenshot.copy')}
            </TileButton>
            <TileButton
              icon="icon-[mingcute--download-2-line]"
              done={saved}
              disabled={state.status !== 'ready' || state.saving}
              onClick={save}
            >
              {t('screenshot.save')}
            </TileButton>
          </div>
          <CornerButton
            label={t('screenshot.close')}
            icon="icon-[mingcute--close-line]"
            className="absolute top-2 left-2"
            onClick={() => {
              captureFeatureUsed('screenshot', 'close')
              screenshotSession.close()
            }}
          />
          {state.status === 'ready' && (
            <CornerButton
              label={t('screenshot.adjust')}
              icon="icon-[mingcute--edit-2-line]"
              className="absolute top-2 right-2"
              onClick={openPreview}
            />
          )}
        </div>
      </m.div>
      <ScreenshotPreviewDialog state={state} saved={saved} onSave={save} />
    </>
  )
}
