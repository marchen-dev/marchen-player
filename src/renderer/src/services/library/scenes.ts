import type { DB_Library } from '@renderer/database/schemas/library'
import { db } from '@renderer/database/db'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { artworkSrc, dominantHue, imageUrl, posterSources } from './artwork'

export interface Scene {
  src: string
  hue?: number
}

function sample(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 36
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return
  ctx.drawImage(image, 0, 0, 64, 36)
  return dominantHue(ctx.getImageData(0, 0, 64, 36).data, 64)
}

async function decode(src: string, cors = false) {
  const image = new Image()
  if (cors) image.crossOrigin = 'anonymous'
  image.src = artworkSrc(src)
  try {
    await image.decode()
    return image
  } catch {
    return undefined
  }
}

// 截图会随进度替换，用内容摘要区分版本。只持久化最近 32 个色相。
const hueKey = 'marchen:library:snapshot-hues'
function readHues(): [string, number][] {
  const entries = JSON.parse(localStorage.getItem(hueKey) ?? '[]')
  return Array.isArray(entries)
    ? entries.filter(
        (pair) => Array.isArray(pair) && typeof pair[0] === 'string' && Number.isFinite(pair[1]),
      )
    : []
}

export async function decodeScene(src: string): Promise<Scene | undefined> {
  const image = await decode(src)
  if (!image || image.naturalWidth / image.naturalHeight < 1.4) return
  let key: string | undefined
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(src))
    key = Array.from(new Uint8Array(digest)).join('.')
    const cached = readHues().find(([id]) => id === key)
    if (cached) return { src, hue: cached[1] }
  } catch {
    // 缓存不可用时仍可正常取色。
  }
  let hue: number | undefined
  try {
    hue = sample(image)
    if (key && hue != null)
      localStorage.setItem(hueKey, JSON.stringify([[key, hue], ...readHues()].slice(0, 32)))
  } catch {
    // 取色或写缓存失败不影响图片展示。
  }
  return { src, hue }
}

export const backdropUrl = (item: DB_Library) => imageUrl(item.artwork?.backdropPath, 'w1280')
const loaded = new Map<string, Scene>()
const pending = new Map<string, Promise<Scene | undefined>>()
function cache(frame: Scene) {
  if (!loaded.has(frame.src) && loaded.size >= 24) loaded.delete(loaded.keys().next().value!)
  loaded.set(frame.src, frame)
}
export function cachedBackdrop(item: DB_Library) {
  const src = backdropUrl(item)
  return src ? loaded.get(src) : undefined
}

async function remember(item: DB_Library, src: string, hue: number) {
  await db.transaction('rw', db.library, async () => {
    const current = await db.library.get(item.animeId)
    if (!current || current.addedAt !== item.addedAt) return
    if (src !== backdropUrl(current) && !posterSources(current).includes(src)) return
    // 后到的海报采样不覆盖横幅色。
    if (current.artwork?.theme && current.artwork.theme.src === backdropUrl(current)) return
    await db.library.update(item.animeId, { artwork: { ...current.artwork, theme: { src, hue } } })
  })
}

async function readImage(
  src: string,
  landscape: boolean,
  stored?: number,
): Promise<Scene | undefined> {
  const image = await decode(src, stored == null)
  if (image) {
    if (landscape && image.naturalWidth / image.naturalHeight < 1.4) return
    return { src, hue: stored ?? sample(image) }
  }
  if (stored != null || artworkSrc(src) !== src) return
  // 非代理图片可能允许展示但不允许跨域取色。
  const fallback = await decode(src)
  if (!fallback || (landscape && fallback.naturalWidth / fallback.naturalHeight < 1.4)) return
  return { src }
}

export function clearArtworkMemory() {
  loaded.clear()
  pending.clear()
}

function loadImage(item: DB_Library, src: string, landscape: boolean) {
  const inflight = pending.get(src)
  if (inflight) return inflight
  const cached = loaded.get(src)
  if (cached) return Promise.resolve(cached)
  const theme = item.artwork?.theme
  const stored = theme?.src === src ? theme.hue : undefined
  const task = readImage(src, landscape, stored)
    .then((frame) => {
      if (frame && pending.get(src) === task) {
        cache(frame)
        if (frame.hue != null && stored == null)
          void remember(item, src, frame.hue).catch((error) =>
            reportOperationalError('player', 'library.theme', error, true),
          )
      }
      return frame
    })
    .catch((error) => {
      reportOperationalError('player', 'library.decode_artwork', error, true)
      return undefined
    })
    .finally(() => {
      if (pending.get(src) === task) pending.delete(src)
    })
  pending.set(src, task)
  return task
}

export async function loadPoster(item: DB_Library) {
  for (const src of posterSources(item)) {
    if (!src) continue
    const frame = await loadImage(item, src, false)
    if (frame) return frame
  }
  return undefined
}
export async function loadBackdrop(item: DB_Library) {
  const src = backdropUrl(item)
  if (!src) return
  const frame = await loadImage(item, src, true)
  if (!frame || frame.hue != null) return frame
  const poster = await loadPoster(item)
  if (poster?.hue != null) {
    const tinted = { src, hue: poster.hue }
    cache(tinted)
    return tinted
  }
  return frame
}
