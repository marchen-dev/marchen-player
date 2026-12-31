import type { DB_Library } from '@renderer/database/schemas/library'
import type { Scene } from '@renderer/services/library/scenes'
import type { CSSProperties } from 'react'
import type { LibraryEntry } from './selectors'
import { readThumbnails } from '@renderer/database/lib/library-playback'
import { ipcClient } from '@renderer/lib/client'
import { cachedFirstScene, rememberFirstScene } from '@renderer/services/library/preview-cache'
import {
  backdropUrl,
  cachedBackdrop,
  decodeScene,
  loadBackdrop,
  loadPoster,
} from '@renderer/services/library/scenes'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useEffect, useState } from 'react'
import { lastEpisode } from './selectors'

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

// 只处理轮播实际需要的下一张回退图。已有四张或前一张仍在选图时不再发起读取。
export function useLocalBackdrop(rows: LibraryEntry[], remote: (Scene | null | undefined)[]) {
  const [local, setLocal] = useState<(Scene | null)[]>([])
  const pending = nextLocalBackdrop(remote, local)
  const item = rows[pending]?.item

  useEffect(() => {
    if (!item) return
    const hashes = item.episodes.flatMap((ep) => (ep.fileHash ? [ep.fileHash] : []))
    const last = lastEpisode(item)?.fileHash
    let live = true
    async function load() {
      const images = await readThumbnails(hashes)
      const preferred = last && images.get(last)
      const fallback = images.values().next().value
      for (const src of new Set([preferred, fallback])) {
        if (!live || !src) continue
        const frame = await decodeScene(src)
        if (frame) {
          if (live && pending === 0 && last && src === preferred) rememberFirstScene(last, frame)
          return frame
        }
      }
      return undefined
    }
    void load()
      .catch((error) => {
        reportOperationalError('player', 'library.thumbnail', error, true)
      })
      .then((frame) => {
        if (live)
          setLocal((prev) => {
            const next = prev.slice()
            next[pending] = frame || null
            return next
          })
      })
    return () => {
      live = false
    }
  }, [pending, item])
  // 继续异步读取最新截图，等待期间首张大图也不必留白。
  const first = pending === 0 && item && cachedFirstScene(lastEpisode(item)?.fileHash)
  return [first ? [first] : local, pending] as const
}

export function nextLocalBackdrop(remote: (Scene | null | undefined)[], local: (Scene | null)[]) {
  let count = 0
  for (let i = 0; i < remote.length && count < 4; i++) {
    if (remote[i] === undefined) break
    if (remote[i] || local[i]) count++
    else if (local[i] === undefined) return i
  }
  return -1
}
