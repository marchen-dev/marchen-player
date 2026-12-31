import { animate, m, useMotionValue, useReducedMotion } from 'framer-motion'
import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { slidePosition } from './slide-geometry'
import { usePointerSlide } from './use-pointer-slide'

function slotsOf(group: HTMLElement) {
  return Array.from(group.querySelectorAll<HTMLButtonElement>(':scope > button'), (button) => ({
    button,
    x: button.offsetLeft + button.offsetWidth / 2,
    y: button.offsetTop + button.offsetHeight / 2,
    width: button.offsetWidth,
    height: button.offsetHeight,
  }))
}

type Movement = 'instant' | 'click' | 'release' | 'cancel'

type Slot = ReturnType<typeof slotsOf>[number]

export function useSelectionPill(selected: number, select: (index: number) => void) {
  // 设置面板的 Portal 比宿主晚挂载，每次重新打开都要按新节点定位。
  const [indicator, setIndicator] = useState<HTMLSpanElement | null>(null)
  const reduced = useReducedMotion()
  const x = useMotionValue(0)
  const y = useMotionValue(0)
  const width = useMotionValue(0)
  const height = useMotionValue(0)
  const scale = useMotionValue(1)
  const draggingRef = useRef(false)
  const releaseTargetRef = useRef<number | null>(null)

  const place = useCallback(
    (slot: Omit<Slot, 'button'> | undefined, movement: Movement) => {
      // 连点从当前显示位置重新缓动，不继承上一段运动的速度。只有拖动松手才回弹。
      const duration = movement === 'click' && (x.isAnimating() || y.isAnimating()) ? 0.09 : 0.14
      const set = (motion: typeof x, next: number) => {
        if (reduced || movement === 'instant') motion.jump(next)
        else if (movement === 'release') {
          void animate(motion, next, { type: 'spring', stiffness: 560, damping: 40, velocity: 0 })
        } else {
          void animate(motion, next, { type: 'tween', duration, ease: 'easeOut' })
        }
      }
      set(width, slot?.width ?? 0)
      if (!slot) return
      set(height, slot.height)
      set(x, slot.x - slot.width / 2)
      set(y, slot.y - slot.height / 2)
      set(scale, draggingRef.current && !reduced ? 1.055 : 1)
    },
    [height, reduced, scale, width, x, y],
  )

  useLayoutEffect(() => {
    const group = indicator?.parentElement
    if (!group) return
    const slots = slotsOf(group)
    let current = slots[selected]
    const released = releaseTargetRef.current === selected
    releaseTargetRef.current = null
    place(current, width.get() === 0 ? 'instant' : released ? 'release' : 'click')
    const observer = new ResizeObserver(() => {
      if (draggingRef.current) return
      const next = slotsOf(group)[selected]
      if (
        next?.x !== current?.x ||
        next?.y !== current?.y ||
        next?.width !== current?.width ||
        next?.height !== current?.height
      ) {
        current = next
        place(next, 'instant')
      }
    })
    observer.observe(group)
    for (const slot of slots) observer.observe(slot.button)
    return () => observer.disconnect()
  }, [indicator, place, selected, width])

  const handlers = usePointerSlide((button) => {
    const group = button.parentElement
    if (!group) return
    // 未选中项走原生点击，快速移向下一项时不抢占指针。
    if (
      button.getAttribute('aria-checked') !== 'true' &&
      button.getAttribute('aria-selected') !== 'true'
    )
      return
    const slots = slotsOf(group)
    if (slots[selected]?.button !== button) return
    let target = selected
    return {
      threshold: 8,
      preview(dx, dy) {
        const next = slidePosition(slots, selected, dx, dy)
        if (!draggingRef.current || target !== next.index) {
          delete slots[target].button.dataset.preview
          target = next.index
          slots[target].button.dataset.preview = ''
        }
        if (!draggingRef.current) group.dataset.sliding = ''
        draggingRef.current = true
        place(next, 'instant')
      },
      finish(commit) {
        draggingRef.current = false
        delete slots[target].button.dataset.preview
        delete group.dataset.sliding
        // 新选项由布局 effect 吸附，避免同一次松手启动两次动画。
        if (commit && target !== selected) {
          releaseTargetRef.current = target
          select(target)
        } else place(slotsOf(group)[selected], commit ? 'release' : 'cancel')
        if (commit) slots[target].button.focus({ preventScroll: true })
      },
    }
  })
  const pill = (
    <m.span
      ref={setIndicator}
      aria-hidden
      data-selection-pill
      style={{ x, y, width, height, scale }}
      className="pointer-events-none absolute top-0 left-0 -z-10 rounded-full bg-white/18 shadow-[inset_0_1px_0_rgb(255_255_255/24%),0_2px_6px_rgb(0_0_0/8%)]"
    />
  )
  return { handlers, pill }
}
