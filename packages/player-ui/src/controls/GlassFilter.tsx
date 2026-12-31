import { useId, useLayoutEffect, useRef } from 'react'
import { getGlassMaps } from './glass-maps'

const scales = { controller: 16, button: 6, hud: 8, toast: 8 }

// 直接放在浮层内，不包裹按钮、不改变拖动区域。普通毛玻璃由 CSS 独立提供。
export function GlassFilter({ variant }: { variant: keyof typeof scales }) {
  const id = useId()
  const svgRef = useRef<SVGSVGElement>(null)
  const imageRef = useRef<SVGFEImageElement>(null)
  useLayoutEffect(() => {
    const surface = svgRef.current?.parentElement
    const map = imageRef.current
    if (!surface || !map || !globalThis.CSS?.supports?.('backdrop-filter', 'url(#glass)')) return
    const lightweight = window.matchMedia('(pointer: coarse), (max-width: 639px)')
    const clear = () => {
      surface.style.removeProperty('--player-lens')
      surface.style.removeProperty('--player-highlight')
    }
    const update = () => {
      if (lightweight.matches) return clear()
      const width = surface.offsetWidth
      const height = surface.offsetHeight
      const radius = Math.min(
        width / 2,
        height / 2,
        Number.parseFloat(getComputedStyle(surface).borderTopLeftRadius),
      )
      if (!(radius > 0)) return clear()
      const maps = getGlassMaps(width, height, radius)
      if (!maps) return clear()
      // Chromium 中百分比尺寸可能导致位移图与浮层错位。
      map.setAttribute('width', String(width))
      map.setAttribute('height', String(height))
      map.setAttribute('href', maps.displacement)
      surface.style.setProperty('--player-highlight', `url("${maps.highlight}")`)
      surface.style.setProperty('--player-lens', `url("#${id}")`)
    }
    const observer = new ResizeObserver(update)
    observer.observe(surface, { box: 'border-box' })
    lightweight.addEventListener('change', update)
    return () => {
      observer.disconnect()
      lightweight.removeEventListener('change', update)
      clear()
    }
  }, [id])
  return (
    <svg
      data-glass-filter
      ref={svgRef}
      width="0"
      height="0"
      aria-hidden
      className="pointer-events-none absolute"
    >
      <defs>
        <filter id={id} x="0%" y="0%" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage ref={imageRef} preserveAspectRatio="none" result="map" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="map"
            scale={scales[variant]}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>
    </svg>
  )
}
