export type TmdbRef = { type: 'movie'; id: number } | { type: 'tv'; id: number; season?: number }
export interface TmdbTitle {
  type: 'movie' | 'tv'
  id: number
  backdropPath: string | null
  posterPath: string | null
}
export interface TmdbSeason {
  type: 'tv'
  id: number
  season: number
  posterPath: string | null
  episodes: Array<{ episodeNumber: number; airDate: string | null; stillPath: string | null }>
}
