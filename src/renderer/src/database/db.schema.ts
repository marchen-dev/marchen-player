import { TABLES } from './constants'

export const dbSchema = {
  [TABLES.HISTORY]:
    '&hash,animeId, episodeId, animeTitle, episodeTitle, progress, duration, cover,thumbnail, danmaku, newBangumi, updatedAt',
  [TABLES.LIBRARY]: '&animeId, lastWatchedAt, addedAt, rating, isOnAir',
}

// 影视库只遍历索引键。用带 hash 的截图索引替换旧的单列索引，避免重复保存大字符串。
export const playbackIndex = '[hash+source.kind+progress+duration]'
export const providerIndex = '[hash+source.sourceId]'
export const thumbnailIndex = '[hash+thumbnail]'
export const librarySchema = {
  [TABLES.HISTORY]: [
    ...dbSchema.history.split(',').filter((key) => key !== 'thumbnail'),
    playbackIndex,
    providerIndex,
    thumbnailIndex,
  ].join(','),
}
