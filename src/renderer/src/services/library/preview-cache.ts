import type { LibraryPlayback } from '@renderer/database/lib/library-playback'
import type { DB_Library } from '@renderer/database/schemas/library'
import type { Scene } from './scenes'
import { jotaiStore } from '@renderer/atoms/store'
import queryClient from '@renderer/lib/query-client'
import { atom } from 'jotai'

// 清空截图后让已挂载的轮播也放弃本地回退图。
export const thumbnailRevisionAtom = atom(0)
const overviewKey = ['library', 'overview'] as const
const thumbnailsKey = ['library', 'rail-thumbnails'] as const
const thumbnailBudget = 8 * 1024 * 1024
export const railLimit = 12

export interface LibraryOverview {
  shows: DB_Library[]
  playback: LibraryPlayback[]
}

// 只在初次渲染读取快照，挂载后的数据始终以 Dexie 订阅为准。沿用查询缓存的回收时间。
export const cachedOverview = () => queryClient.getQueryData<LibraryOverview>(overviewKey)
interface RailPreview {
  images: Map<string, string | null>
  firstScene?: Scene
}

const cachedRail = () => queryClient.getQueryData<RailPreview>(thumbnailsKey)
export const cachedThumbnails = () => cachedRail()?.images

// 只复用已通过横幅宽高比校验、且仍是相同截图的首图。
export function cachedFirstScene(hash?: string) {
  const rail = cachedRail()
  if (hash && rail?.firstScene && rail.images.get(hash) === rail.firstScene.src)
    return rail.firstScene
  return undefined
}

export function rememberFirstScene(hash: string, frame: Scene) {
  const rail = cachedRail()
  if (rail?.images.get(hash) === frame.src)
    queryClient.setQueryData(thumbnailsKey, { images: rail.images, firstScene: frame })
}

export function rememberOverview(data: LibraryOverview) {
  queryClient.setQueryData(overviewKey, data)
}

export function rememberThumbnails(images: Map<string, string | null>) {
  // 按首屏顺序保留，null 表示已确认没有截图。只缓存 Data URL，不持有解码后的图片。
  let remaining = thumbnailBudget
  const saved = new Map<string, string | null>()
  for (const [hash, src] of images) {
    if (saved.size >= railLimit) break
    const bytes = (src?.length ?? 0) * 2
    if (bytes > remaining) continue
    remaining -= bytes
    saved.set(hash, src)
  }
  const firstScene = cachedRail()?.firstScene
  queryClient.setQueryData(thumbnailsKey, {
    images: saved,
    firstScene:
      firstScene && saved.values().next().value === firstScene.src ? firstScene : undefined,
  })
}

let generation = 0
export const previewGeneration = () => generation
export function cancelLibraryPreview() {
  generation++
}
export function clearLibraryThumbnails() {
  cancelLibraryPreview()
  queryClient.removeQueries({ queryKey: thumbnailsKey, exact: true })
  jotaiStore.set(thumbnailRevisionAtom, (revision) => revision + 1)
}
