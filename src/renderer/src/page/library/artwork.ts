import type { DB_Library } from '@renderer/database/schemas/library'
import type { Scene } from '@renderer/services/library/scenes'
import type { CSSProperties } from 'react'
import { ipcClient } from '@renderer/lib/client'
import {
  backdropUrl,
  cachedBackdrop,
  loadBackdrop,
  loadPoster,
} from '@renderer/services/library/scenes'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useEffect, useState } from 'react'

// 按剧照色相在四组参考色间连续过渡，粉色跨过 0° 后接暖黄。
const playbackColors = [
  { hue: 46, base: '#fcf0d6', fill: '#f7e1ad', icon: '#986818', text: '#674f25', time: '#806c49' },
  { hue: 156, base: '#dff3eb', fill: '#bfe7d7', icon: '#228261', text: '#275847', time: '#507569' },
  { hue: 215, base: '#e2ecfa', fill: '#c6dcf6', icon: '#35659a', text: '#354e6b', time: '#65758b' },
  { hue: 350, base: '#fbe5eb', fill: '#f7ccd8', icon: '#ae4968', text: '#733e52', time: '#896372' },
]

function playbackStyle(hue: number) {
  const index = playbackColors.findIndex((color) => color.hue >= hue)
  const right = playbackColors[index < 0 ? 0 : index]
  const left = playbackColors.at(index <= 0 ? -1 : index - 1)!
  const amount = (((hue - left.hue + 360) % 360) / ((right.hue - left.hue + 360) % 360)) * 100
  const mix = (key: 'base' | 'fill' | 'icon' | 'text' | 'time') =>
    amount === 100 ? right[key] : `color-mix(in oklch, ${left[key]}, ${right[key]} ${amount}%)`
  return {
    '--play-base': mix('base'),
    '--play-fill': mix('fill'),
    '--play-icon': mix('icon'),
    '--play-text': mix('text'),
    '--play-time': mix('time'),
  }
}

export function sceneStyle(scene?: Pick<Scene, 'hue'>): CSSProperties {
  return scene?.hue == null
    ? {}
    : ({
        ...playbackStyle(scene.hue),
        '--library-hue': String(scene.hue),
        '--library-tint-s': '58%',
        '--library-light-s': '55%',
        '--library-dark-s': '78%',
      } as CSSProperties)
}

// 每次挂载仅根据进入时已有的地址选一次图。未决为 undefined，null 表示已选定本地回退。
export function useFixedBackdrops(items: DB_Library[]) {
  const [initial] = useState(() => {
    let remaining = 4
    return items.map((item) => (backdropUrl(item) && remaining-- > 0 ? item : null))
  })
  const [frames, setFrames] = useState(() =>
    initial.map((item) => (item ? cachedBackdrop(item) : null)),
  )
  useEffect(() => {
    const cleanups = initial.map((item, index) => {
      if (!item) return undefined
      return selectBackdrop(item, (scene) => {
        setFrames((previous) => {
          if (previous[index] !== undefined) return previous
          const next = previous.slice()
          next[index] = scene ?? null
          return next
        })
      })
    })
    return () => cleanups.forEach((cleanup) => cleanup?.())
  }, [initial])
  return frames
}

export function usePosterTheme(item: DB_Library, enabled: boolean) {
  const [poster, setPoster] = useState<Scene>()
  useEffect(() => {
    if (!enabled) return
    let live = true
    void loadPoster(item).then((result) => {
      if (live) setPoster(result)
    })
    return () => {
      live = false
    }
  }, [item, enabled])
  return poster
}

// 选择时限只影响当前视图，超时不取消正在填充的图片缓存。
export function selectBackdrop(item: DB_Library, commit: (scene?: Scene) => void) {
  let settled = false
  const stop = () => {
    settled = true
    clearTimeout(timer)
  }
  const finish = (scene?: Scene) => {
    if (settled) return
    stop()
    commit(scene)
  }
  const timeout = () => finish(cachedBackdrop(item))
  const src = backdropUrl(item)
  let timer = setTimeout(timeout, 300)
  if (src && ipcClient) {
    void ipcClient.app
      .hasArtwork({ src })
      .then((hit) => {
        if (!hit || settled) return
        clearTimeout(timer)
        timer = setTimeout(timeout, 1500)
      })
      .catch((error) => reportOperationalError('ipc', 'library.has_artwork', error, true))
  }
  void loadBackdrop(item).then(finish)
  return stop
}
