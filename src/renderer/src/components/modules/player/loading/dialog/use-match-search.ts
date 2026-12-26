import type { MatchedVideoType } from '@renderer/atoms/player'
import type { MatchResponseV2 } from '@renderer/request/models/match'
import { useMemo, useState } from 'react'
import { useSearchAnime } from './hooks'

interface Selection {
  work?: number
  episode?: number
  detail?: boolean
}

export function useMatchSearch(match?: MatchResponseV2) {
  const [value, setValue] = useState('')
  const query = value.trim()
  const result = useSearchAnime(query)
  const [initial, setInitial] = useState<Selection>({})
  const [manual, setManual] = useState<Selection>({})
  const current = query ? manual : initial
  const select = query ? setManual : setInitial
  const works = useMemo(() => {
    if (query)
      return result.pending || query.length < 2 || result.isError
        ? []
        : (result.data ?? []).filter((item) => item.episodes.length)
    const grouped = new Map<
      number,
      {
        animeId: number
        animeTitle: string
        episodes: { episodeId: number; episodeTitle: string }[]
      }
    >()
    for (const item of match?.matches ?? []) {
      const { animeId, episodeId } = item
      let work = grouped.get(animeId)
      if (!work) {
        work = { animeId, animeTitle: item.animeTitle ?? '', episodes: [] }
        grouped.set(animeId, work)
      }
      work.episodes.push({ episodeId, episodeTitle: item.episodeTitle ?? '' })
    }
    return Array.from(grouped.values())
  }, [query, result.pending, result.isError, result.data, match])
  const work = works.find((w) => w.animeId === current.work)
  const episode = work?.episodes.find((e) => e.episodeId === current.episode)
  const selected: MatchedVideoType | undefined =
    work && episode
      ? {
          animeId: work.animeId,
          animeTitle: work.animeTitle,
          episodeId: episode.episodeId,
          episodeTitle: episode.episodeTitle,
        }
      : undefined
  return {
    value,
    query,
    change: (next: string) => {
      setValue(next)
      setManual({})
    },
    works,
    work,
    current,
    select,
    selected,
    result,
  }
}
