import type { LibraryEntry } from './selectors'
import { db } from '@renderer/database/db'
import { readPlayback, readThumbnails, recoverWatchMarkers } from '@renderer/database/lib/library-playback'
import { i18n } from '@renderer/lib/i18n'
import { artworkSrc, posterSources } from '@renderer/services/library/artwork'
import {
  cachedOverview,
  cachedThumbnails,
  cancelLibraryPreview,
  previewGeneration,
  railLimit,
  rememberFirstScene,
  rememberOverview,
  rememberThumbnails,
} from '@renderer/services/library/preview-cache'
import { backdropUrl, decodeScene } from '@renderer/services/library/scenes'
import { reportOperationalError } from '@renderer/services/telemetry/operational-errors'
import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect } from 'react'
import { lastEpisode, libraryRows, watchingSources } from './selectors'

export function useLibraryOverview() {
  const shows = useLiveQuery(() => db.library.toArray(), [])
  const playback = useLiveQuery(readPlayback, [])
  useLayoutEffect(() => {
    // 进入页面后，较早发起的悬停查询不能覆盖实时数据。
    cancelLibraryPreview()
    if (shows && playback) rememberOverview({ shows, playback })
  }, [shows, playback])
  useEffect(() => {
    if (!shows || !playback) return
    void recoverWatchMarkers(shows, playback).catch((error) =>
      reportOperationalError('player', 'library.recover', error, true),
    )
  }, [shows, playback])
  return shows && playback ? { shows, playback } : cachedOverview()
}

const hashesOf = (entries: LibraryEntry[]) =>
  entries.flatMap(({ next }) => (next?.fileHash ? [next.fileHash] : []))

async function readRow(hashes: string[]) {
  const images = await readThumbnails(hashes)
  return new Map(hashes.map((hash) => [hash, images.get(hash) ?? null]))
}

// 只订阅当前横排或虚拟列表已挂载的行。进度变化不改变 hash 时无需重建查询。
export function useRowThumbnails(entries: LibraryEntry[], rail: boolean) {
  const hashes = hashesOf(entries)
  const images = useLiveQuery(() => readRow(hashes), [JSON.stringify(hashes)])
  useLayoutEffect(() => {
    if (rail && images) rememberThumbnails(images)
  }, [rail, images])
  return images ?? cachedThumbnails()
}

function warmImage(src?: string) {
  if (!src) return
  const image = new Image()
  image.src = artworkSrc(src)
  // 图片不可用时仍由卡片按原有顺序回退。
  void image.decode().catch(() => {})
}

export async function preloadLibrary() {
  cancelLibraryPreview()
  const generation = previewGeneration()
  try {
    const [shows, playback] = await Promise.all([db.library.toArray(), readPlayback()])
    if (generation !== previewGeneration()) return
    rememberOverview({ shows, playback })
    const { watching, all } = libraryRows(shows, playback, i18n.language)
    const rail = watching.slice(0, railLimit)
    const images = await readRow(hashesOf(rail))
    if (generation !== previewGeneration()) return
    rememberThumbnails(images)
    // 只预解码首屏最多五张横卡和一行海报。无远程横幅时复用第一张截图的解码结果。
    const first = rail[0]?.item
    const hash = first && !backdropUrl(first) ? lastEpisode(first)?.fileHash : undefined
    const backdrop = hash && images.get(hash)
    for (const entry of rail.slice(0, 5)) {
      const fileHash = entry.next?.fileHash
      const src = (fileHash && images.get(fileHash)) || watchingSources(entry).find(Boolean)
      if (src !== backdrop) warmImage(src)
    }
    for (const { item } of all.slice(0, 7)) warmImage(posterSources(item).find(Boolean))
    if (hash && backdrop) {
      const scene = await decodeScene(backdrop)
      if (scene && generation === previewGeneration()) rememberFirstScene(hash, scene)
    }
  } catch (error) {
    reportOperationalError('player', 'library.preload', error, true)
  }
}
