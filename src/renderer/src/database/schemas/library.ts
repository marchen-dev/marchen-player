import type { TmdbRef } from '@renderer/request/models/tmdb'
export interface DB_LibraryEpisode {
  episodeId: number
  episodeNumber: number
  title: string
  airDate: string
  fileHash?: string
  stillPath?: string
}

export interface DB_Library {
  animeId: number
  title: string
  imageUrl: string
  externalIds?: { tmdb?: TmdbRef }
  metadataUpdatedAt?: string
  artwork?: {
    theme?: { src: string; hue: number }
    posterPath?: string
    backdropPath?: string
    seasonPosterPath?: string
    checkedAt?: string
    seasonCheckedAt?: string
  }
  type: string
  typeDescription: string
  rating: number
  summary: string
  totalEpisodes: number
  airDate: string
  isOnAir: boolean
  tags: string[]
  intro: string
  episodes: DB_LibraryEpisode[]
  watchedEpisodeIds: number[]
  lastWatchedEpisodeId?: number
  lastWatchedAt: string
  addedAt: string
}
