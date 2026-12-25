import type { TmdbRef, TmdbSeason, TmdbTitle } from '../models/tmdb'
import { Get } from '../ofetch'

export const tmdb = {
  title: ({ type, id }: TmdbRef) =>
    Get<TmdbTitle>(`/tmdb/${type}/${id}`, undefined, { silent: true }),
  season: (id: number, season: number) =>
    Get<TmdbSeason>(`/tmdb/tv/${id}/season/${season}`, undefined, { silent: true }),
}
