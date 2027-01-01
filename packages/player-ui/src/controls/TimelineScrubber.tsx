import type { KeyboardEvent, PointerEvent } from 'react'
import { AnimatePresence, m } from 'framer-motion'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { cn } from '../lib/cn'
import { formatTime } from '../lib/format-time'
import {
  bufferedAheadRatio,
  placePreviewBubble,
  timelineTimeFromPointer,
} from './timeline-scrubber-math'

export interface TimelineScrubberProps {
  buffered?: readonly (readonly [number, number])[] | undefined
  label: string
  currentTime: number
  duration: number
  onSeek: (time: number) => void
  remotePreview?: boolean
  onPreview?: (time: number, signal: AbortSignal, buffered: boolean) => Promise<string>
  beginScrub?: () => { move: (time: number) => void; finish: (time?: number) => void } | undefined
  onSeekingChange?: (seeking: boolean) => void
}

/** 指针在进度条上的位置：时间 + 用于摆放预览框的坐标（均相对进度条左边缘，单位 px） */
interface ScrubPoint {
  time: number
  x: number
  minLeft: number
  maxRight: number
}

// 缩略图最大显示尺寸：控制栏最宽 520px，预览框约占三分之一，不压住上方按钮行。
// 抽帧仍按 240px 宽输出（见 NativePlayer），高分屏下缩小显示反而更清晰。
const PREVIEW_MAX_WIDTH = 160
const PREVIEW_MAX_HEIGHT = 96
const DEFAULT_ASPECT_RATIO = 16 / 9
// 预览框 p-1 的左右内边距合计
const BUBBLE_PADDING = 8
// 拖动时只显示时间的气泡宽度估计值（含 "1:23:45"），只用于边界计算
const TIME_ONLY_BUBBLE_WIDTH = 64
// 预览框与控制栏边缘保持的间距
const BUBBLE_EDGE_GAP = 4
// 离开进度条后的宽限：擦过边缘再回来不会闪烁
const LEAVE_GRACE_MS = 80

export const TimelineScrubber = ({
  label,
  buffered,
  currentTime,
  duration,
  onSeek,
  onPreview,
  remotePreview = false,
  beginScrub,
  onSeekingChange,
}: TimelineScrubberProps) => {
  const activePointerRef = useRef<number | null>(null)
  const releasePointerListenersRef = useRef<(() => void) | null>(null)
  const leaveTimerRef = useRef<number | null>(null)
  useEffect(
    () => () => {
      releasePointerListenersRef.current?.()
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current)
    },
    [],
  )
  const [drag, setDrag] = useState<ScrubPoint | null>(null)
  const [hover, setHover] = useState<ScrubPoint | null>(null)
  const [preview, setPreview] = useState<{
    owner: TimelineScrubberProps['onPreview']
    time: number
    url?: string
  }>()
  // 记录最近一帧的宽高比，让图片区在整个悬停过程中尺寸不变；首帧前按 16:9 占位
  const [aspectRatio, setAspectRatio] = useState(DEFAULT_ASPECT_RATIO)
  const disabled = !Number.isFinite(duration) || duration <= 0
  const dragTime = drag?.time ?? null
  const visibleTime = dragTime ?? currentTime
  const progress = disabled ? 0 : clamp(visibleTime / duration, 0, 1)
  const bufferedWidth = bufferedAheadRatio(buffered, visibleTime, duration)
  const scrub = drag ?? hover
  // 只合并取图目标，时间标签、拖动和点击仍使用原始位置。
  const step = remotePreview ? 1 : 0.5
  const frameTime =
    drag === null && hover !== null
      ? Math.min(duration, Math.round(hover.time / step) * step)
      : null
  // 取帧期间缓冲条的变化不应重启正在进行的请求。
  const isBuffered = useEffectEvent(
    (time: number) => !!buffered?.some(([a, b]) => a <= time && time < b),
  )
  const current = !onPreview || preview?.owner === onPreview ? preview : undefined
  const previewUrl = current?.url
  const failed = current?.time === frameTime && !previewUrl
  const pending = !!onPreview && frameTime !== null && current?.time !== frameTime
  const [loading, setLoading] = useState(false)
  // 以连续等待时间为准，移动到另一个时间点时沿用已经启动的计时。
  useEffect(() => {
    if (!pending) return
    const timer = window.setTimeout(setLoading, 150, true)
    return () => {
      window.clearTimeout(timer)
      setLoading(false)
    }
  }, [pending])

  useEffect(() => {
    // 不在这里清空旧帧：新帧到达前继续显示上一帧，预览框尺寸保持不变。
    if (frameTime === null || !onPreview) return
    const controller = new AbortController()
    void onPreview(frameTime, controller.signal, isBuffered(frameTime))
      .then((url) => {
        if (!controller.signal.aborted) setPreview({ owner: onPreview, time: frameTime, url })
      })
      .catch(() => {
        if (!controller.signal.aborted) setPreview({ owner: onPreview, time: frameTime })
      })
    return () => controller.abort()
  }, [onPreview, frameTime])

  const cancelLeave = () => {
    if (leaveTimerRef.current === null) return
    window.clearTimeout(leaveTimerRef.current)
    leaveTimerRef.current = null
  }

  /** 结束一次悬停：下次进入从占位开始，不闪现别处的旧帧 */
  const endHover = () => {
    cancelLeave()
    setHover(null)
    setPreview(undefined)
  }

  const scrubPointAt = (element: HTMLElement, clientX: number): ScrubPoint => {
    const rect = element.getBoundingClientRect()
    // 预览框以控制栏为边界；找不到控制栏（如移动端底栏）时退回进度条自身
    const bounds =
      element.closest<HTMLElement>('[data-player-floating-controller]')?.getBoundingClientRect() ??
      rect
    return {
      time: timelineTimeFromPointer(clientX, rect.left, rect.width, duration),
      x: clamp(clientX - rect.left, 0, rect.width),
      minLeft: bounds.left - rect.left + BUBBLE_EDGE_GAP,
      maxRight: bounds.right - rect.left - BUBBLE_EDGE_GAP,
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0 || activePointerRef.current !== null) return
    event.preventDefault()
    const element = event.currentTarget
    const pointerId = event.pointerId
    activePointerRef.current = pointerId
    element.setPointerCapture(pointerId)
    cancelLeave()
    // 拖动期间不再跟随悬停，预览框收缩为只显示时间的气泡
    setHover(null)
    const start = scrubPointAt(element, event.clientX)
    setDrag(start)
    const gesture = beginScrub?.()
    gesture?.move(start.time)
    onSeekingChange?.(true)

    const targetTime = (clientX: number) => scrubPointAt(element, clientX).time
    const cleanup = () => {
      window.removeEventListener('pointermove', move, true)
      window.removeEventListener('pointerup', finish, true)
      window.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('blur', blur)
      releasePointerListenersRef.current = null
    }
    const end = () => {
      activePointerRef.current = null
      cleanup()
      if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId)
      setDrag(null)
      endHover()
      onSeekingChange?.(false)
    }
    const move = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      const point = scrubPointAt(element, pointer.clientX)
      setDrag(point)
      gesture?.move(point.time)
    }
    const finish = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId !== pointerId) return
      const target = targetTime(pointer.clientX)
      end()
      if (gesture) gesture.finish(target)
      else onSeek(target)
    }
    const cancel = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId === pointerId) blur()
    }
    const blur = () => {
      end()
      gesture?.finish()
    }
    // Capture 是事件路由机制，不是用户取消意图。中途失去 capture 仍在窗口松开时提交一次；
    // 只有 pointercancel、窗口失焦或组件卸载才取消，避免滑块跳回但定位命令丢失。
    window.addEventListener('pointermove', move, true)
    window.addEventListener('pointerup', finish, true)
    window.addEventListener('pointercancel', cancel, true)
    window.addEventListener('blur', blur)
    releasePointerListenersRef.current = () => {
      cleanup()
      gesture?.finish()
    }
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointerRef.current !== null || event.pointerType !== 'mouse') return
    cancelLeave()
    setHover(scrubPointAt(event.currentTarget, event.clientX))
  }

  const handlePointerLeave = (event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) return
    cancelLeave()
    leaveTimerRef.current = window.setTimeout(endHover, LEAVE_GRACE_MS)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return
    const step = event.shiftKey ? 30 : 5
    let target: number | null = null
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') target = currentTime - step
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') target = currentTime + step
    if (event.key === 'Home') target = 0
    if (event.key === 'End') target = duration
    if (target === null) return
    event.preventDefault()
    onSeek(clamp(target, 0, duration))
  }

  return (
    <div
      data-no-controller-drag
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-disabled={disabled}
      aria-valuemin={0}
      aria-valuemax={Math.max(duration, 0)}
      aria-valuenow={Math.round(visibleTime)}
      aria-valuetext={`${formatTime(visibleTime)} / ${formatTime(duration)}`}
      className={cn(
        'no-drag-region group relative flex h-7 min-w-0 flex-1 touch-none items-center outline-none',
        'focus-visible:[&_[data-timeline-track]]:ring-2 focus-visible:[&_[data-timeline-track]]:ring-[var(--player-focus)]',
        disabled && 'pointer-events-none opacity-40',
      )}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
    >
      <div
        data-timeline-track
        className="relative h-[5px] w-full overflow-hidden rounded-full bg-[var(--player-track)] shadow-sm transition-[height] duration-150 group-hover:h-1.5 group-focus-visible:h-1.5 motion-reduce:transition-none"
      >
        {bufferedWidth > 0 && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 bg-white/50"
            style={{ left: `${progress * 100}%`, width: `${bufferedWidth * 100}%` }}
          />
        )}
        <span
          className="absolute inset-y-0 left-0 bg-[var(--player-progress)]"
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      <span
        className="player-slider-thumb no-drag-region pointer-events-auto absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-transform duration-150 group-hover:scale-110 group-focus-visible:scale-110 motion-reduce:transition-none"
        style={{ left: `${progress * 100}%` }}
      />

      <AnimatePresence>
        {scrub && (
          <PreviewBubble
            key="timeline-preview"
            point={scrub}
            dragging={drag !== null}
            // 没有抽帧能力时只显示时间；seeking 期间 onPreview 暂缺但已有旧帧时继续显示
            showFrame={!failed && Boolean(onPreview || previewUrl)}
            loading={loading && pending}
            previewUrl={previewUrl}
            aspectRatio={aspectRatio}
            onFrameLoad={setAspectRatio}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

interface PreviewBubbleProps {
  point: ScrubPoint
  dragging: boolean
  loading: boolean
  showFrame: boolean
  previewUrl?: string
  aspectRatio: number
  onFrameLoad: (aspectRatio: number) => void
}

/**
 * 悬停预览框：缩略图 + 时间。
 * 位置紧跟指针不做缓动（跟手），只对出现 / 消失和拖动时的收缩做过渡。
 */
const PreviewBubble = ({
  point,
  dragging,
  showFrame,
  loading,
  previewUrl,
  aspectRatio,
  onFrameLoad,
}: PreviewBubbleProps) => {
  const frameSize = fitPreviewFrame(aspectRatio)
  const frameVisible = showFrame && !dragging
  const bubbleWidth = frameVisible ? frameSize.width + BUBBLE_PADDING : TIME_ONLY_BUBBLE_WIDTH
  const placement = placePreviewBubble(point.x, bubbleWidth, point.minLeft, point.maxRight)

  return (
    <m.output
      className="player-glass bg-player-surface pointer-events-none absolute bottom-full mb-3.5 flex w-max flex-col items-center rounded-xl border border-white/15 p-1 text-xs font-medium text-white tabular-nums shadow-lg"
      style={{ left: placement.center, x: '-50%' }}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.12, ease: 'easeOut' } }}
      exit={{ opacity: 0, y: 4, transition: { duration: 0.1, ease: 'easeIn' } }}
    >
      <m.div
        className="relative overflow-hidden rounded-lg bg-black/25"
        // 首次出现即为拖动态（如触屏直接按下）时不播放收缩动画
        initial={false}
        animate={
          frameVisible
            ? { width: frameSize.width, height: frameSize.height, opacity: 1, marginBottom: 4 }
            : { width: 0, height: 0, opacity: 0, marginBottom: 0 }
        }
        transition={{ duration: 0.15, ease: 'easeOut' }}
      >
        {previewUrl && (
          <m.img
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12 }}
            src={previewUrl}
            alt=""
            data-player-preview
            className="size-full object-contain"
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget
              if (naturalWidth > 0 && naturalHeight > 0) onFrameLoad(naturalWidth / naturalHeight)
            }}
          />
        )}
        <AnimatePresence>
          {loading && frameVisible && (
            <m.span
              aria-hidden
              data-preview-loading
              className="absolute inset-0 grid place-items-center bg-black/25"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
            >
              <i className="icon-[mingcute--loading-line] size-4 animate-spin text-white/85 [animation-duration:800ms] motion-reduce:animate-none" />
            </m.span>
          )}
        </AnimatePresence>
      </m.div>
      <span className="block px-1.5 py-0.5 text-center">{formatTime(point.time)}</span>
      <span
        aria-hidden
        className="absolute top-full size-0 -translate-x-1/2 border-x-[5px] border-t-[5px] border-x-transparent border-t-black"
        style={{ left: `calc(50% + ${placement.caretOffset}px)` }}
      />
    </m.output>
  )
}

/** 按宽高比把缩略图放进 160×96 的框内，竖屏片源以高度为准 */
const fitPreviewFrame = (aspectRatio: number) => {
  const height = Math.min(PREVIEW_MAX_HEIGHT, PREVIEW_MAX_WIDTH / aspectRatio)
  return { width: Math.round(height * aspectRatio), height: Math.round(height) }
}

const clamp = (value: number, minimum: number, maximum: number) =>
  Math.min(Math.max(value, minimum), maximum)
