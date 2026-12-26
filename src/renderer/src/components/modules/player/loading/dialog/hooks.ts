import { jotaiStore } from '@renderer/atoms/store'
import { apiClient } from '@renderer/request'
import { useQuery } from '@tanstack/react-query'
import { atomWithReset } from 'jotai/utils'
import { useEffect, useState } from 'react'

export const showMatchAnimeDialogAtom = atomWithReset<{ open: boolean; hash?: string }>({
  open: false,
})

export const showMatchAnimeDialog = (open: boolean, hash?: string) =>
  jotaiStore.set(showMatchAnimeDialogAtom, { open, hash })

export function useSearchAnime(query: string) {
  const [text, setText] = useState('')
  useEffect(() => {
    const timer = setTimeout(setText, 350, query)
    return () => clearTimeout(timer)
  }, [query])
  const result = useQuery({
    queryKey: [apiClient.search.Searchkeys, text],
    queryFn: async () => {
      const response = await apiClient.search.getSearchEpisodes({ anime: text })
      if (response.success === false) throw new Error(response.errorMessage || '搜索失败')
      return response.animes
    },
    enabled: query.length > 1 && text === query,
  })
  return { ...result, pending: text !== query || result.isPending }
}
