import type { Database } from '@/lib/database.types.ts'
import { supabase } from '@/lib/supabase.ts'

// The only search file that talks to Supabase.

type Returned = Database['public']['Functions']['search']['Returns'][number]
type Nullable = 'body' | 'file_id' | 'file_name' | 'file_kind' | 'mime_type' | 'size_bytes'

/** One result of search(): a message, or a file with its message. The SQL leaves the other half empty. */
export type SearchResult = Omit<Returned, Nullable> & { [K in Nullable]: Returned[K] | null }
export type SearchKind = Database['public']['Enums']['search_kind']
export type SearchCursor = { createdAt: string; id: string } | null

/** One page (50) of what I can read that matches, newest first, before the cursor. */
export async function search(query: string, kind: SearchKind, channelId: string | null, before: SearchCursor): Promise<SearchResult[]> {
  const { data, error } = await supabase.rpc('search', {
    p_query: query,
    p_kind: kind,
    ...(channelId ? { p_channel_id: channelId } : {}),
    ...(before ? { p_before_created_at: before.createdAt, p_before_id: before.id } : {}),
  })
  if (error) throw error
  return data as SearchResult[]
}
