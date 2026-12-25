import { bangumi } from './api/bangumi'
import { comment } from './api/comment'
import { match } from './api/match'
import { search } from './api/search'
import { tmdb } from './api/tmdb'

export const apiClient = {
  tmdb,
  match,
  comment,
  search,
  bangumi,
}
