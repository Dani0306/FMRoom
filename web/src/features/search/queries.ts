import { useInfiniteQuery } from '@tanstack/react-query'
import { search, type SearchCursor, type SearchKind, type SearchResult } from './api.ts'
import { searchable } from './match.ts'

export type { SearchKind, SearchResult }

const PAGE = 50

/**
 * The results of a search, page by page (50, newest first). Memory only: lib/query.ts leaves
 * `['search', …]` out of what is written to the device; a search is a moment's answer.
 */
export function useSearch(query: string, kind: SearchKind, channelId: string | null) {
  const words = query.trim()
  return useInfiniteQuery({
    queryKey: ['search', kind, words, channelId],
    queryFn: ({ pageParam }) => search(words, kind, channelId, pageParam),
    initialPageParam: null as SearchCursor,
    getNextPageParam: (last: SearchResult[]): SearchCursor | undefined => {
      const oldest = last.at(-1)
      if (last.length < PAGE || !oldest) return undefined
      return { createdAt: oldest.created_at, id: kind === 'files' ? oldest.file_id! : oldest.message_id }
    },
    enabled: searchable(words),
    staleTime: 30_000,
    gcTime: 5 * 60_000,
  })
}
